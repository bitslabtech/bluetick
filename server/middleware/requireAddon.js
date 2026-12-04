const { getAddonAccess } = require('../utils/addonAccess');

/**
 * Blocks the route unless the account has the add-on: bought and not expired, or included in its
 * current live plan (see utils/addonAccess.js). Superadmins bypass the check.
 * Team members resolve to their owner's account in auth, so they share the owner's add-ons.
 *
 * @param {string} moduleKey - The unique key of the add-on (e.g., 'ai_bot')
 */
const requireAddon = (moduleKey) => {
    return async (req, res, next) => {
        try {
            if (!req.user) return res.status(401).json({ error: 'Authentication required' });
            if (req.user.isAdmin) return next();

            const access = await getAddonAccess(req.user.id, moduleKey);
            if (!access.addon) {
                return res.status(404).json({ error: `Add-on ${moduleKey} not found.` });
            }
            if (!access.active) {
                return res.status(403).json({
                    error: 'Add-on Required',
                    code: 'ADDON_EXPIRED',
                    message: `You do not have access to this feature. Please get the '${access.addon.name}' add-on.`,
                    addon: access.addon.name,
                    expiredAt: access.endsAt || null
                });
            }
            next();
        } catch (error) {
            console.error(`Entitlement Check Error [${moduleKey}]:`, error);
            res.status(500).json({ error: 'Server error during entitlement verification' });
        }
    };
};

module.exports = requireAddon;
