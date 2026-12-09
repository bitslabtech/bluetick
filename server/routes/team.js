const express = require('express');
const router = express.Router();
const auth = require('../middleware/auth');
const User = require('../models/User');
const Plan = require('../models/Plan');
const Contact = require('../models/Contact');
const Template = require('../models/Template');
const Message = require('../models/Message');
const crypto = require('crypto');
const logActivity = require('../utils/logger');
const { Op } = require('sequelize');
const { isUserOnline, disconnectUser } = require('../socket');
const { applyPrivacyMask } = require('../utils/privacy');
const { canManageTeam } = require('../config/permissions');

const MEMBER_ROLES = ['admin', 'custom', 'editor', 'viewer'];

// Who may manage the team: the owner, or an admin member the owner has not switched off
// ("Manage team" in the Team editor). For a member, the auth middleware already sets
// req.user.id to the OWNER's id, so every query below stays inside the owner's team;
// realId is the person acting. Sends the 403 itself and returns null when refused.
function teamActor(req, res) {
    if (!canManageTeam(req.user)) {
        res.status(403).json({ error: 'Only the account owner, or an admin they allow, can manage the team.', code: 'FORBIDDEN' });
        return null;
    }
    return { ownerId: req.user.id, isOwner: !req.user.parentUserId, actorId: req.user.realId || req.user.id };
}

// An admin manager may change ordinary members only: never the owner, another admin, or themselves.
function mayChange(actor, target) {
    if (actor.isOwner) return true;
    return String(target.id) !== String(actor.actorId) && String(target.teamRole || '').toLowerCase() !== 'admin';
}

// Only the owner decides who is an admin and who may manage the team.
function checkRoleChange(actor, role) {
    if (!MEMBER_ROLES.includes(String(role))) return 'Choose a valid role.';
    if (!actor.isOwner && role === 'admin') return 'Only the account owner can make someone an admin.';
    return null;
}
function policyFor(actor, teamPolicy) {
    if (!teamPolicy || typeof teamPolicy !== 'object') return teamPolicy;
    if (actor.isOwner) return teamPolicy;
    const { canManageTeam: _ignored, ...rest } = teamPolicy;
    return rest;
}

// Seats come from the OWNER's plan and top-ups, whoever is acting.
async function seatsFor(req, actor) {
    const owner = actor.isOwner ? req.user : await User.findByPk(actor.ownerId);
    const { resolvePlanForUser } = require('../services/accountPlan');
    const ownerPlan = owner ? await resolvePlanForUser(owner) : null;
    const planLimit = ownerPlan ? ownerPlan.teamMemberLimit : 0;
    const topupValid = !!(owner && owner.teamMemberTopupExpiry && new Date(owner.teamMemberTopupExpiry) > new Date());
    const topupSeats = topupValid ? (owner.extraTopupTeamMembers || 0) : 0;
    return { planLimit, topupSeats, memberLimit: planLimit + topupSeats, topupExpiry: topupValid ? owner.teamMemberTopupExpiry : null };
}

// GET all team members (the owner, or an admin allowed to manage the team)
router.get('/', auth, async (req, res) => {
    try {
        const actor = teamActor(req, res);
        if (!actor) return;

        const team = await User.findAll({
            where: {
                [Op.or]: [
                    // A deleted member keeps parentUserId (history) but is no longer on the team.
                    { parentUserId: req.user.id, status: { [Op.ne]: 'deleted' } },
                    { id: req.user.id } // Include the owner themselves in the list
                ]
            },
            attributes: ['id', 'name', 'email', 'teamRole', 'teamPermissions', 'teamPolicy', 'createdAt', 'lastLogin', 'parentUserId', 'teamMemberDisabled', 'teamMemberDisabledAt']
        });

        // Map online status (safe - socket may not be ready)
        const teamWithStatus = team.map(member => {
            const memberObj = member.toJSON();
            try {
                memberObj.isOnline = isUserOnline(memberObj.id);
            } catch (e) {
                memberObj.isOnline = false;
            }
            return memberObj;
        });

        // Limits for UI display (top-up seats count only while they haven't expired)
        const { planLimit, topupSeats, memberLimit, topupExpiry } = await seatsFor(req, actor);

        res.json({
            members: teamWithStatus,
            limit: memberLimit,
            planLimit,
            topupSeats,
            topupExpiry
        });
    } catch (err) {
        console.error('Fetch team error:', err);
        res.status(500).json({ error: 'Server Error' });
    }
});

// POST Generate an invitation link for a new member
router.post('/invite', auth, async (req, res) => {
    try {
        const { role = 'viewer', permissions = [], teamPolicy = { inboxVisibility: 'see_all', phonePrivacy: 'visible' } } = req.body;

        const actor = teamActor(req, res);
        if (!actor) return;
        const roleError = checkRoleChange(actor, role);
        if (roleError) return res.status(403).json({ error: roleError, code: 'FORBIDDEN' });
        const invitePolicy = policyFor(actor, teamPolicy);

        // Check if the owner has reached their combined team limit (plan + purchased topup)
        const { memberLimit } = await seatsFor(req, actor);

        // Deleted members no longer hold a seat.
        const currentMemberCount = await User.count({ where: { parentUserId: req.user.id, status: { [Op.ne]: 'deleted' } } });

        if (currentMemberCount >= memberLimit) {
            return res.status(403).json({ error: `You have reached your team member limit of ${memberLimit} seat${memberLimit !== 1 ? 's' : ''}. Please upgrade your plan or purchase more seats from the Store.` });
        }

        // Generate a random 32-char token
        const rawToken = crypto.randomBytes(16).toString('hex');

        // We will store the token, role, and permissions temporarily in the owner's record (simplistic) OR we can just pass an encrypted payload in the URL.
        // Let's pass an AES encrypted payload in the URL so it's stateless.
        const payload = JSON.stringify({
            parentId: req.user.id,
            role,
            permissions,
            exp: Date.now() + (24 * 60 * 60 * 1000) // 24 hours
        });

        // Encrypt payload (Using a simple base64 for now, for real production you'd use AES or jwt.sign)
        const jwt = require('jsonwebtoken');
        const token = jwt.sign(
            { parentId: req.user.id, role, permissions, teamPolicy: invitePolicy },
            process.env.JWT_SECRET,
            { expiresIn: '24h' }
        );

        const inviteLink = `${process.env.FRONTEND_URL || 'http://localhost:5173'}/register?invite=${token}`;

        await logActivity(req, 'TEAM_INVITE_GENERATED', `Generated invite link for role: ${role}`);

        res.json({ inviteLink, token, msg: 'Invite link generated. It is valid for 24 hours.' });

    } catch (err) {
        console.error('Invite error:', err);
        res.status(500).json({ error: 'Server Error' });
    }
});

// POST Process an invite token (User joins team)
// This happens after Registration, or during Registration. 
// We'll expose a dedicated endpoint to "Consume" an invite if they are already logged in, OR the register UI can pass it.
router.post('/join', auth, async (req, res) => {
    try {
        const { token } = req.body;
        const jwt = require('jsonwebtoken');

        let decoded;
        try {
            decoded = jwt.verify(token, process.env.JWT_SECRET);
        } catch (e) {
            return res.status(400).json({ error: 'Invalid or expired invite token.' });
        }

        const { parentId, role, permissions, teamPolicy } = decoded;

        if (parentId === req.user.id) {
            return res.status(400).json({ error: 'You cannot join your own team.' });
        }

        // Check limits again
        const parentUser = await User.findByPk(parentId);
        if (!parentUser) return res.status(404).json({ error: 'Parent account not found.' });

        const { resolvePlanForUser } = require('../services/accountPlan');
        const ownerPlan = await resolvePlanForUser(parentUser);
        const planLimit = ownerPlan ? ownerPlan.teamMemberLimit : 0;
        // Apply topup seats only if still valid
        const topupValid = parentUser.teamMemberTopupExpiry && new Date(parentUser.teamMemberTopupExpiry) > new Date();
        const topupSeats = topupValid ? (parentUser.extraTopupTeamMembers || 0) : 0;
        const memberLimit = planLimit + topupSeats;
        // #45: count the seats and convert the joining user into a member UNDER a per-owner lock, so
        // two people accepting invites at the same instant can't both slip past the seat limit.
        const { withAccountLock } = require('../utils/accountLock');
        const joinResult = await withAccountLock(parentId, async (t) => {
            const currentMemberCount = await User.count({ where: { parentUserId: parentId, status: { [Op.ne]: 'deleted' } }, transaction: t });
            if (currentMemberCount >= memberLimit) {
                return { ok: false, reason: 'limit' };
            }
            const member = await User.findByPk(req.user.id, { transaction: t });
            if (!member) return { ok: false, reason: 'not_found' };

            member.parentUserId = parentId;
            member.teamRole = role;
            member.teamPermissions = permissions;
            if (teamPolicy) {
                member.teamPolicy = teamPolicy;
            }
            await member.save({ transaction: t });
            return { ok: true, member };
        });

        if (!joinResult.ok) {
            if (joinResult.reason === 'not_found') return res.status(404).json({ error: 'Current user not found in DB.' });
            return res.status(403).json({ error: 'The team owner has reached their maximum member limit.' });
        }
        const newTeamMember = joinResult.member;

        await logActivity(Object.assign({}, req, { user: { id: parentId } }), 'TEAM_MEMBER_JOINED', `User ${newTeamMember.email} joined the team as ${role}.`);

        res.json({ msg: 'Successfully joined the team!', parentName: parentUser.name });
    } catch (err) {
        console.error('Join team error:', err);
        res.status(500).json({ error: 'Server Error' });
    }
});

// GET Member Analytics/Stats — full detail
router.get('/:id/stats', auth, async (req, res) => {
    try {
        const targetMemberId = req.params.id;
        const ownerId = req.user.id; // always the workspace owner (auth middleware aliases sub-users)

        // Verify authorization: the owner, an admin allowed to manage the team, or the user themselves
        if (req.user.parentUserId && req.user.realId !== targetMemberId && !canManageTeam(req.user)) {
            return res.status(403).json({ error: 'Unauthorized to view these stats.' });
        }

        // Fetch team member profile info — only someone on THIS team (the owner or a member)
        const member = await User.findByPk(targetMemberId, {
            attributes: ['id', 'name', 'email', 'teamRole', 'teamPermissions', 'createdAt', 'lastLogin', 'parentUserId']
        });
        if (!member || (String(member.id) !== String(ownerId) && String(member.parentUserId) !== String(ownerId))) {
            return res.status(404).json({ error: 'Member not found.' });
        }

        // Summary counts (safe against missing createdById column)
        let contactsAdded = 0, templatesCreated = 0, messagesSent = 0;
        let recentMessages = [], recentContacts = [];
        let activityTimeline = [];

        try {
            const { Op, Sequelize } = require('sequelize');
            const { sequelize } = require('../config/database');
            const thirtyDaysAgo = new Date();
            thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

            [contactsAdded, templatesCreated, messagesSent] = await Promise.all([
                Contact.count({ where: { createdById: targetMemberId, userId: ownerId } }),
                Template.count({ where: { createdById: targetMemberId, userId: ownerId } }),
                Message.count({ where: { createdById: targetMemberId, userId: ownerId } })
            ]);

            // Recent messages sent by this member (last 10)
            recentMessages = await Message.findAll({
                where: { createdById: targetMemberId, userId: ownerId },
                order: [['createdAt', 'DESC']],
                limit: 10,
                include: [Template],
                attributes: ['id', 'status', 'recipientCount', 'createdAt', 'campaignName']
            });

            // Recent contacts added by this member (last 5)
            recentContacts = await Contact.findAll({
                where: { createdById: targetMemberId, userId: ownerId },
                order: [['createdAt', 'DESC']],
                limit: 5,
                attributes: ['id', 'name', 'phone', 'createdAt']
            });

            // Daily activity timeline — messages created per day over last 30 days
            const dailyCounts = await Message.findAll({
                where: {
                    createdById: targetMemberId,
                    userId: ownerId,
                    createdAt: { [Op.gte]: thirtyDaysAgo }
                },
                attributes: [
                    [sequelize.fn('date_trunc', 'day', sequelize.col('createdAt')), 'day'],
                    [sequelize.fn('count', sequelize.col('id')), 'count']
                ],
                group: [sequelize.fn('date_trunc', 'day', sequelize.col('createdAt'))],
                order: [[sequelize.fn('date_trunc', 'day', sequelize.col('createdAt')), 'ASC']],
                raw: true
            });

            // Build full 30-day timeline filling gaps with 0s
            const dayMap = {};
            dailyCounts.forEach(r => {
                const key = new Date(r.day).toISOString().split('T')[0];
                dayMap[key] = parseInt(r.count);
            });
            for (let i = 29; i >= 0; i--) {
                const d = new Date();
                d.setDate(d.getDate() - i);
                const key = d.toISOString().split('T')[0];
                activityTimeline.push({ date: key, campaigns: dayMap[key] || 0 });
            }

        } catch (countErr) {
            console.warn('Member stats query error (column may not exist yet):', countErr.message);
        }

        res.json({
            member: member.toJSON(),
            summary: { contactsAdded, templatesCreated, messagesSent },
            activityTimeline,
            recentMessages: recentMessages.map(m => ({
                id: m.id,
                name: m.campaignName || m.Template?.name || 'Untitled Campaign',
                status: m.status,
                recipients: m.recipientCount,
                date: m.createdAt
            })),
            recentContacts: recentContacts.map(c => {
                const contactData = c.toJSON();
                return {
                    id: contactData.id,
                    name: contactData.name,
                    phone: applyPrivacyMask(contactData.phone, req.user),
                    date: contactData.createdAt
                };
            })
        });
    } catch (err) {
        console.error('Fetch member stats error:', err);
        res.status(500).json({ error: 'Server Error' });
    }
});


// PUT Update a member's role/permissions
router.put('/:id/permissions', auth, async (req, res) => {
    try {
        const actor = teamActor(req, res);
        if (!actor) return;

        const { role, permissions, teamPolicy } = req.body;
        const targetMember = await User.findOne({ where: { id: req.params.id, parentUserId: req.user.id } });

        if (!targetMember) return res.status(404).json({ error: 'Member not found.' });
        if (!mayChange(actor, targetMember)) return res.status(403).json({ error: 'Only the account owner can change an admin or your own access.', code: 'FORBIDDEN' });
        const roleError = checkRoleChange(actor, role);
        if (roleError) return res.status(403).json({ error: roleError, code: 'FORBIDDEN' });

        targetMember.teamRole = role;
        targetMember.teamPermissions = permissions;
        if (teamPolicy) {
            targetMember.teamPolicy = policyFor(actor, teamPolicy);
        }
        await targetMember.save();

        await logActivity(req, 'TEAM_MEMBER_UPDATED', `Updated permissions for ${targetMember.email}`);

        res.json({ msg: 'Member updated successfully.', member: {
            id: targetMember.id, name: targetMember.name, email: targetMember.email,
            teamRole: targetMember.teamRole, teamPermissions: targetMember.teamPermissions,
            teamPolicy: targetMember.teamPolicy, createdAt: targetMember.createdAt, lastLogin: targetMember.lastLogin
        } });
    } catch (err) {
        console.error('Update member error:', err);
        res.status(500).json({ error: 'Server Error' });
    }
});

// PATCH enable/disable a team member — the owner suspends or restores a member's
// access without removing them from the workspace. Disabled members are blocked at
// login and on their next request mid-session (see auth.js / middleware/auth.js).
router.patch('/:id/status', auth, async (req, res) => {
    try {
        const actor = teamActor(req, res);
        if (!actor) return;

        const { disabled } = req.body;
        if (typeof disabled !== 'boolean') {
            return res.status(400).json({ error: 'A boolean "disabled" value is required.' });
        }

        const targetMember = await User.findOne({ where: { id: req.params.id, parentUserId: req.user.id } });
        if (!targetMember) return res.status(404).json({ error: 'Member not found.' });
        if (!mayChange(actor, targetMember)) return res.status(403).json({ error: 'Only the account owner can disable an admin or yourself.', code: 'FORBIDDEN' });

        targetMember.teamMemberDisabled = disabled;
        targetMember.teamMemberDisabledAt = disabled ? new Date() : null;
        await targetMember.save();
        // Cut their open live connection too, or it keeps receiving the team's chats.
        if (disabled) disconnectUser(targetMember.id);

        await logActivity(req, disabled ? 'TEAM_MEMBER_DISABLED' : 'TEAM_MEMBER_ENABLED',
            `${disabled ? 'Disabled' : 'Enabled'} team member ${targetMember.email}`);

        res.json({
            msg: `Member ${disabled ? 'disabled' : 'enabled'} successfully.`,
            member: {
                id: targetMember.id,
                email: targetMember.email,
                teamMemberDisabled: targetMember.teamMemberDisabled,
                teamMemberDisabledAt: targetMember.teamMemberDisabledAt
            }
        });
    } catch (err) {
        console.error('Toggle member status error:', err);
        res.status(500).json({ error: 'Server Error' });
    }
});

// DELETE Remove a member from the team
router.delete('/:id', auth, async (req, res) => {
    try {
        const actor = teamActor(req, res);
        if (!actor) return;

        const targetMember = await User.findOne({ where: { id: req.params.id, parentUserId: req.user.id } });
        if (!targetMember) return res.status(404).json({ error: 'Member not found.' });
        if (!mayChange(actor, targetMember)) return res.status(403).json({ error: 'Only the account owner can remove an admin or yourself.', code: 'FORBIDDEN' });

        // No free tier (decision #1): unlink to a solo account with NO active plan.
        // The save hook clears planId (the 'Free' sentinel resolves to no plan), and
        // Expired status makes the checkout wall explicit — they must pick a plan
        // (or a trial, if still eligible) to use the workspace on their own.
        targetMember.parentUserId = null;
        targetMember.teamRole = 'owner';
        targetMember.teamPermissions = [];
        targetMember.plan = 'Free';           // canonical no-plan sentinel (planId → null via hook)
        targetMember.planStatus = 'Expired';
        targetMember.planExpiry = null;
        await targetMember.save();
        // Their open live connection is still in this team's room: close it.
        disconnectUser(targetMember.id);

        await logActivity(req, 'TEAM_MEMBER_REMOVED', `Removed ${targetMember.email} from the team.`);

        res.json({ msg: 'Member removed from team.' });
    } catch (err) {
        console.error('Delete member error:', err);
        res.status(500).json({ error: 'Server Error' });
    }
});


// GET /for-assign - Lightweight member list for the assignment dropdown
router.get('/for-assign', auth, async (req, res) => {
    try {
        const ownerId = req.user.parentUserId || req.user.id;

        const members = await User.findAll({
            where: {
                [Op.or]: [
                    { parentUserId: ownerId, status: { [Op.ne]: 'deleted' } },
                    { id: ownerId } // Include owner themselves
                ]
            },
            attributes: ['id', 'name', 'email', 'teamRole']
        });

        // Attach online status
        const result = members.map(m => {
            const obj = m.toJSON();
            try { obj.isOnline = isUserOnline(obj.id); } catch { obj.isOnline = false; }
            return obj;
        });

        res.json(result);
    } catch (err) {
        console.error('for-assign error:', err);
        res.status(500).json({ error: 'Server Error' });
    }
});

module.exports = router;
