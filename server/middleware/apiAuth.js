const crypto = require('crypto');
const ApiKey = require('../models/ApiKey');
const User = require('../models/User');

module.exports = async function (req, res, next) {
    const apiKeyRaw = req.header('x-api-key');

    if (!apiKeyRaw) {
        return res.status(401).json({ error: 'No API key provided. Add your key in the x-api-key header.' });
    }

    try {
        // Hash the incoming key to compare with the database
        const keyHash = crypto.createHash('sha256').update(apiKeyRaw).digest('hex');

        // Look up the key
        const apiKey = await ApiKey.findOne({ where: { keyHash, isActive: true } });

        if (!apiKey) {
            return res.status(401).json({ error: 'Invalid or revoked API key.' });
        }

        // Fetch user
        const dbUser = await User.findByPk(apiKey.userId);
        if (!dbUser) {
            return res.status(401).json({ error: 'User associated with this key no longer exists.' });
        }

        // ─── Subscription Checks ───────────────────────────────────────────────
        // Resolve by plan id (rename-safe) and use the workspace OWNER's plan for
        // team members (H5), not the member's own leftover sign-up plan.
        const { getAccountPlan } = require('../services/accountPlan');
        const { apiAccess } = require('../services/planAccess');
        const acct = await getAccountPlan(dbUser);

        // One shared rule decides developer-API access (plan includes API, active, not
        // expired — trials refused), so the API and the in-app key screen never disagree (#32).
        const access = apiAccess(acct);
        if (!access.ok) {
            const body = { error: access.error, code: access.code, action: access.action, planName: access.planName };
            if (access.expiredAt) body.expiredAt = access.expiredAt;
            return res.status(access.status).json(body);
        }

        // ─── Attach context to request ─────────────────────────────────────────

        // Update lastUsedAt non-blocking
        ApiKey.update({ lastUsedAt: new Date() }, { where: { id: apiKey.id } })
            .catch(err => console.error('[apiAuth] Failed updating lastUsedAt:', err));

        // Expose resolved api key id and scopes for downstream use
        req.apiKey = {
            id: apiKey.id,
            scopes: apiKey.scopes || ['messages:send', 'contacts:read']
        };

        // Attach user to request, mirroring standard auth.js
        req.user = {
            id: dbUser.id,
            realId: dbUser.id,
            parentUserId: dbUser.parentUserId,
            teamRole: dbUser.teamRole,
            teamPermissions: dbUser.teamPermissions,
            teamPolicy: dbUser.teamPolicy,
            plan: dbUser.plan
        };

        // MAGIC INHERITANCE: If acting as a team member, alias all queries to parent's workspace
        if (dbUser.parentUserId) {
            req.user.id = dbUser.parentUserId;
        }

        next();
    } catch (err) {
        console.error('[apiAuth] Error:', err);
        res.status(500).json({ error: 'Server error during API authentication.' });
    }
};
