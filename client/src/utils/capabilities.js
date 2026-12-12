/**
 * Client-side capability check (#62) — reads the capability map the SERVER computed and sent
 * on /api/auth/me (user.capabilities), instead of the browser re-deriving permissions from the
 * role. This keeps the UI in step with what the server actually enforces (config/permissions.js
 * on the server), so the two can't drift: if the role→capability mapping changes on the server,
 * the UI follows automatically.
 *
 * Keep these keys identical to the server's CAPABILITY_ROLES keys.
 */
export const CAPABILITIES = {
    BILLING: 'billing:manage',
    SETTINGS: 'settings:manage',
    INTEGRATIONS: 'integrations:manage',
    APIKEYS: 'apikeys:manage',
    TEAM: 'team:manage',
    ACCOUNT_DELETE: 'account:delete',
};

/**
 * Does the current user hold a capability?
 *  - platform admin (isAdmin) or the workspace owner (no parentUserId) → always true
 *    (the server grants them everything; this also keeps the owner usable before /me returns);
 *  - any team member → only what user.capabilities says.
 * If capabilities haven't loaded yet for a team member (e.g. a stale cached user from before this
 * field existed), deny the sensitive action — the server enforces it regardless, and the next
 * /api/auth/me refresh fills the map in.
 */
export function can(user, capability) {
    if (!user) return false;
    if (user.isAdmin || !user.parentUserId) return true;
    const caps = user.capabilities;
    if (caps && typeof caps === 'object') return caps[capability] === true;
    return false;
}
