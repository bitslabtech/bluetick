const { roleHasCapability, CAPABILITY_LABELS } = require('../config/permissions');

/**
 * Gate a sensitive action behind the acting user's role (#3). MUST run after the `auth`
 * middleware (it reads req.user). Platform admins and the workspace owner always pass;
 * a team member passes only if their role carries the capability (see config/permissions).
 *
 * Use it on the MUTATING endpoints only — read endpoints stay open so a viewer keeps
 * read-only access. Returns 403 with code 'FORBIDDEN' and the required capability so the
 * client can show a precise message.
 *
 *   router.post('/plan', auth, requireCapability('billing:manage'), handler)
 */
function requireCapability(capability) {
    return (req, res, next) => {
        if (!req.user) {
            return res.status(401).json({ error: 'Authentication required.', code: 'SESSION_INVALID' });
        }
        // Platform admin, or the workspace owner (team members have a parentUserId) → full access.
        if (req.user.isAdmin || !req.user.parentUserId) return next();

        if (roleHasCapability(req.user.teamRole, capability)) return next();

        return res.status(403).json({
            error: `Your role does not allow you to ${CAPABILITY_LABELS[capability] || 'perform this action'}. Please ask the account owner.`,
            code: 'FORBIDDEN',
            requiredCapability: capability
        });
    };
}

module.exports = requireCapability;
