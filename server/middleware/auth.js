const jwt = require('jsonwebtoken');

module.exports = async function (req, res, next) {
    // Get token from HttpOnly cookie FIRST, then fall back to headers for backward compat
    const token = req.cookies?.bt_token
        || req.header('x-auth-token')
        || req.header('Authorization')?.replace('Bearer ', '');

    // Check if not token
    if (!token) {
        return res.status(401).json({ error: 'No token, authorization denied', code: 'SESSION_INVALID' });
    }

    // Verify token
    try {
        const decoded = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] });
        req.user = decoded.user;

        // Fresh user row for status, session, team and plan checks: only the columns used here, kept for a
        // few seconds and cleared on any change to the user (utils/authUserCache.js, plan section 3.1).
        const { getAuthUser } = require('../utils/authUserCache');
        const dbUser = await getAuthUser(req.user.id);

        if (dbUser) {
            // #7: Account status and per-user session revocation are enforced on EVERY
            // request, so a suspend/delete or a password change ("log out everywhere")
            // takes effect within one request — not after the token's natural lifetime.
            // All three clear the client session (code SESSION_INVALID).
            if (dbUser.status === 'deleted') {
                return res.status(401).json({ error: 'This account no longer exists.', code: 'SESSION_INVALID' });
            }
            if (dbUser.status === 'suspended') {
                return res.status(401).json({ error: dbUser.deletionScheduledFor ? 'This account has been closed.' : 'Your account has been suspended.', code: 'SESSION_INVALID' });
            }
            if (dbUser.sessionsRevokedAt) {
                // Compare at second granularity: decoded.iat is whole seconds, so a token
                // issued in the same second as the revocation (the current session's fresh
                // token) is kept, while every earlier token is rejected.
                const revokedAtSec = Math.floor(new Date(dbUser.sessionsRevokedAt).getTime() / 1000);
                if (decoded.iat < revokedAtSec) {
                    return res.status(401).json({ error: 'Session ended. Please sign in again.', code: 'SESSION_INVALID' });
                }
            }

            req.user.realId = req.user.id;
            req.user.isAdmin = dbUser.isAdmin; // Override JWT with DB truth
            req.user.parentUserId = dbUser.parentUserId;
            req.user.teamRole = dbUser.teamRole;
            req.user.teamPermissions = dbUser.teamPermissions;
            req.user.teamPolicy = dbUser.teamPolicy;
            // Team members inherit the workspace OWNER's subscription (H5): the
            // owner's plan governs access and enforcement, not the member's own
            // leftover sign-up plan/trial. Admin status stays the acting user's.
            let subjectUser = dbUser;
            if (dbUser.parentUserId) {
                const owner = await getAuthUser(dbUser.parentUserId);
                // A closed (deleted, or suspended / awaiting deletion) workspace locks its team out too.
                if (owner && (owner.status === 'deleted' || owner.status === 'suspended')) {
                    return res.status(401).json({ error: 'This workspace has been closed.', code: 'SESSION_INVALID' });
                }
                if (owner) subjectUser = owner;
            }
            req.user.plan = subjectUser.plan;
            req.user.planId = subjectUser.planId;
            req.user.planStatus = subjectUser.planStatus;
            req.user.planExpiry = subjectUser.planExpiry;
            req.user.extraTopupTeamMembers = dbUser.extraTopupTeamMembers;
            req.user.teamMemberTopupExpiry = dbUser.teamMemberTopupExpiry;
            req.user.lastSeenRoadmapAt = dbUser.lastSeenRoadmapAt;

            // ─── Subscription Enforcement ─────────────────────────────────────────
            // Verify admin token early so we can use it for the subscription bypass below.
            // A mere presence check is not enough — any expired/invalid token must be rejected.
            const adminTokenRaw = req.cookies?.bt_admin_token || req.header('x-admin-token');
            let verifiedAdminUser = null;
            if (adminTokenRaw) {
                try {
                    const adminDecoded = jwt.verify(adminTokenRaw, process.env.JWT_SECRET, { algorithms: ['HS256'] });
                    if (adminDecoded.user && adminDecoded.user.isAdmin) {
                        verifiedAdminUser = adminDecoded.user;
                        req.impersonator = verifiedAdminUser; // set once here
                    }
                } catch (ignore) { /* invalid/expired token — treat as absent */ }
            }

            // Admins and impersonated sessions are never blocked by subscription checks.
            if (!dbUser.isAdmin && !verifiedAdminUser) {
                // Team enable/disable: a member whose owner has suspended them is
                // blocked on EVERY request (not path-exempt — unlike an expired plan,
                // they can't self-resolve), with the owner named so they know who to
                // ask. subjectUser is the owner for a member.
                if (dbUser.parentUserId && dbUser.teamMemberDisabled) {
                    return res.status(403).json({
                        error: `Your access has been disabled by ${(subjectUser && (subjectUser.company || subjectUser.name)) || 'the account owner'}. Please contact them to restore it.`,
                        code: 'TEAM_MEMBER_DISABLED'
                    });
                }

                // Allow billing, auth, and public endpoints even if expired.
                // /api/team/join too: accepting an invite makes the user a member governed by the
                // owner's plan, so their own (often missing) plan must not stop them joining.
                const allowedPaths = ['/api/auth', '/api/account', '/api/billing', '/api/plans', '/api/system', '/api/webhook', '/api/coupons', '/api/support', '/api/team/join'];
                const isAllowedPath = allowedPaths.some(p => req.originalUrl.startsWith(p));

                if (!isAllowedPath) {
                    // Block suspended/pending users (owner's subscription for team members)
                    if (subjectUser.planStatus && ['Suspended', 'Pending'].includes(subjectUser.planStatus)) {
                        console.log('[AUTH MIDDLEWARE 403] PLAN_INACTIVE', subjectUser.planStatus, 'Path:', req.originalUrl);
                        return res.status(403).json({
                            error: `Your account is currently ${subjectUser.planStatus}. Please complete your subscription setup.`,
                            code: 'PLAN_INACTIVE'
                        });
                    }

                    // Block users whose plan has explicitly been set to Expired by scheduler
                    if (subjectUser.planStatus === 'Expired') {
                        console.log('[AUTH MIDDLEWARE 403] PLAN_EXPIRED', 'Path:', req.originalUrl);
                        return res.status(403).json({
                            error: 'Your subscription has expired. Please renew your plan to continue.',
                            code: 'PLAN_EXPIRED',
                            expiredAt: subjectUser.planExpiry
                        });
                    }

                    // Safety net: if planExpiry is past, block regardless of planStatus value.
                    // This catches cases where the scheduler hasn't run yet (Trial/Active with elapsed date).
                    // True free plans always have planExpiry = null so they are naturally excluded.
                    if (subjectUser.planExpiry && new Date(subjectUser.planExpiry) < new Date()) {
                        console.log('[AUTH MIDDLEWARE 403] PLAN_EXPIRED_DATE', subjectUser.planExpiry, 'Path:', req.originalUrl);
                        return res.status(403).json({
                            error: `Your subscription expired on ${new Date(subjectUser.planExpiry).toLocaleDateString()}. Please renew your plan to continue.`,
                            code: 'PLAN_EXPIRED_DATE',
                            expiredAt: subjectUser.planExpiry
                        });
                    }

                    // No free tier (decision #1): an account whose subscription resolves
                    // to no real plan — the retired "Free" sentinel, or a plan that no
                    // longer exists — must pay. A real plan always carries a planId after
                    // the id backfill, so this extra lookup only runs for legacy rows
                    // without one (and never for trials, which keep a real plan).
                    if (!subjectUser.planId) {
                        const { resolvePlanForUser } = require('../services/accountPlan');
                        const resolved = await resolvePlanForUser(subjectUser);
                        if (!resolved) {
                            console.log('[AUTH MIDDLEWARE 403] PLAN_REQUIRED', 'Path:', req.originalUrl);
                            return res.status(403).json({
                                error: 'Your account has no active plan. Please choose a plan to continue.',
                                code: 'PLAN_REQUIRED'
                            });
                        }
                    }
                }
            }
            // ─────────────────────────────────────────────────────────────────────

            // MAGIC INHERITANCE: If acting as a team member, alias all standard queries to parent's workspace
            if (dbUser.parentUserId) {
                req.user.id = dbUser.parentUserId;
            }
        } else {
            return res.status(401).json({ error: 'User account no longer exists', code: 'SESSION_INVALID' });
        }


        // NEW: Check for Global Session Kill
        const SystemConfig = require('../models/SystemConfig');
        // Use cached config to prevent DB overloading
        const config = await SystemConfig.getCachedConfig();
        const tokenIssuedAt = new Date(decoded.iat * 1000); // JWT iat is seconds

        if (config.lastSessionKill && tokenIssuedAt < config.lastSessionKill) {
            return res.status(401).json({ error: 'Session expired by admin. Please login again.', code: 'SESSION_INVALID' });
        }

        next();
    } catch (err) {
        // Only a bad / expired token means "log in again". A database or other server fault must
        // not look like a dead session, or clients (mobile especially) would be signed out by an outage.
        const tokenProblem = ['JsonWebTokenError', 'TokenExpiredError', 'NotBeforeError'].includes(err?.name);
        if (tokenProblem) return res.status(401).json({ error: 'Token is not valid', code: 'SESSION_INVALID' });
        console.error('[AUTH MIDDLEWARE] Server error (session not rejected):', err?.message);
        res.status(503).json({ error: 'Service temporarily unavailable. Please try again.' });
    }
};
