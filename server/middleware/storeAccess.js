/**
 * Online store access for team members: the same rule as the web sidebar.
 *  - Workspace owner, team admin and platform admin: always.
 *  - Team member with the custom role: only when teamPermissions includes 'menu_wastore'.
 *
 * Use after `auth`. Public storefront routes must not use it.
 */
const canUseStore = (u) => {
    if (!u) return false;
    const isCustomMember = !!u.parentUserId && u.teamRole === 'custom' && !u.isAdmin;
    if (!isCustomMember) return true;
    return permList(u.teamPermissions).includes('menu_wastore');
};

// JSON columns can come back as a string on some MySQL/MariaDB setups.
function permList(v) {
    if (Array.isArray(v)) return v;
    if (typeof v === 'string') {
        try { const p = JSON.parse(v); return Array.isArray(p) ? p : []; } catch { return []; }
    }
    return [];
}

const NO_ACCESS = { error: 'You do not have access to the Online store.', code: 'no_store_access' };

const requireStoreAccess = (req, res, next) => (canUseStore(req.user) ? next() : res.status(403).json(NO_ACCESS));

module.exports = { canUseStore, requireStoreAccess, NO_ACCESS };
