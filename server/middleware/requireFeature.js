const { hasFeatureAccess } = require('../config/permissions');

/**
 * Gate a feature behind the per-member `menu_*` toggle the owner sets in the Team editor
 * (User.teamPermissions) — part of #3. MUST run after the `auth` middleware (it reads
 * req.user). The owner, platform admins and 'admin' team members always pass; any other
 * team member passes only if the owner has enabled that menu for them.
 *
 * Use it for features that are per-member grantable rather than role-fixed, e.g. the Meta
 * Ads Maker (real ad spend) and CTWA. A member without the toggle has the menu hidden in
 * the UI anyway; this makes the API agree, so the menu toggle can't be bypassed by calling
 * the endpoint directly.
 *
 *   router.use(auth); router.use(requireFeature('menu_meta_ads', 'use the Meta Ads Maker'));
 */
const DEFAULT_LABELS = {
    menu_meta_ads: 'use the Meta Ads Maker',
    menu_ctwa: 'use Click-to-WhatsApp Ads',
};

function requireFeature(menuKey, label) {
    const action = label || DEFAULT_LABELS[menuKey] || 'use this feature';
    return (req, res, next) => {
        if (!req.user) {
            return res.status(401).json({ error: 'Authentication required.', code: 'SESSION_INVALID' });
        }
        if (hasFeatureAccess(req.user, menuKey)) return next();
        return res.status(403).json({
            error: `Your role does not allow you to ${action}. Please ask the account owner to enable it for you.`,
            code: 'FORBIDDEN',
            requiredFeature: menuKey,
        });
    };
}

module.exports = requireFeature;
