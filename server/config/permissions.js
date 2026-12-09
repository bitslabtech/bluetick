/**
 * Central role → capability model (#3 / #33).
 *
 * ONE source of truth for who may perform account-level sensitive ACTIONS. Read access
 * stays open to all team members (viewer = read-only); only the write capabilities below
 * are restricted. Anything not listed here is not gated by this model and remains
 * available to every member exactly as before (e.g. content, chat, contacts).
 *
 * Roles live in User.teamRole: 'owner' (the account owner — parentUserId is null),
 * 'admin', 'editor', 'viewer', 'custom'. The workspace owner and platform admins
 * (User.isAdmin) implicitly hold EVERY capability, so they are never listed in the arrays.
 *
 * Decision #1 (locked): owner/admin = all; editor = content/chat only; viewer = read-only;
 * custom = menu-based feature access but NOT these sensitive admin actions.
 */

// capability → the team roles (besides owner / platform-admin) that are allowed it.
const CAPABILITY_ROLES = {
    'billing:manage':      ['admin'],   // change plan, buy add-ons, payment/billing settings
    'settings:manage':     ['admin'],   // app / business / security settings
    'integrations:manage': ['admin'],   // connect / disconnect WhatsApp & Meta, webhooks, dev ecosystem
    'apikeys:manage':      ['admin'],   // create / revoke developer API keys
    'team:manage':         ['admin'],   // invite / remove / change team members — admins only while the
                                        // owner leaves their "Manage team" switch on (canManageTeam below)
    'account:delete':      [],          // OWNER ONLY — not even an admin team member
};

// Human-readable action names for 403 messages.
const CAPABILITY_LABELS = {
    'billing:manage':      'manage billing',
    'settings:manage':     'change settings',
    'integrations:manage': 'manage integrations',
    'apikeys:manage':      'manage API keys',
    'team:manage':         'manage the team',
    'account:delete':      'delete the account',
};

/** Does a team role carry a capability? (owner / platform-admin are handled by the caller.) */
function roleHasCapability(role, capability) {
    const allowed = CAPABILITY_ROLES[capability];
    if (!allowed) return false; // unknown capability → deny by default
    return allowed.includes(String(role || '').toLowerCase());
}

/**
 * Per-member FEATURE access (the `menu_*` toggles the owner sets per team member in the
 * Team editor, stored in User.teamPermissions). This is separate from the role-based
 * capabilities above: it lets the owner grant or deny individual features (e.g. the Meta
 * Ads Maker, which spends real ad-account money) to a specific member, instead of the
 * feature being hard-wired to a role.
 *
 * Rule (mirrors the existing server check in routes/wastoreQuotations.js and the client
 * Sidebar menu-gating, now enforced for these features too):
 *   - platform admin (isAdmin) or the workspace owner (no parentUserId) → always allowed;
 *   - an 'admin' team member → allowed (admins hold every menu, as the Team UI reflects);
 *   - any other team member → allowed only if teamPermissions includes the menu key.
 */
function hasFeatureAccess({ isAdmin, parentUserId, teamRole, teamPermissions } = {}, menuKey) {
    if (isAdmin || !parentUserId) return true;
    if (String(teamRole || '').toLowerCase() === 'admin') return true;
    return Array.isArray(teamPermissions) && teamPermissions.includes(menuKey);
}

/**
 * May this user manage the team (invite, edit, disable, remove members)?
 *   - platform admin or the workspace owner → yes;
 *   - an 'admin' team member → yes, unless the owner switched it off for them
 *     (teamPolicy.canManageTeam === false; missing means on, so admins have it by default);
 *   - anyone else → no.
 * What an admin manager may change is narrower than the owner (see routes/team.js).
 */
function canManageTeam({ isAdmin, parentUserId, teamRole, teamPolicy } = {}) {
    if (isAdmin || !parentUserId) return true;
    if (String(teamRole || '').toLowerCase() !== 'admin') return false;
    return !(teamPolicy && teamPolicy.canManageTeam === false);
}

/** Does this user context hold a capability? The single check used by the server and the client map. */
function userHasCapability(ctx = {}, capability) {
    if (ctx.isAdmin || !ctx.parentUserId) return true;
    if (capability === 'team:manage') return canManageTeam(ctx);
    return roleHasCapability(ctx.teamRole, capability);
}

/**
 * The full capability map for a user context, for sending to the client so the UI can
 * gate from the SAME source the server enforces (#62 — no more client/server drift).
 */
function capabilitiesFor(ctx = {}) {
    return Object.keys(CAPABILITY_ROLES).reduce((o, c) => { o[c] = userHasCapability(ctx, c); return o; }, {});
}

module.exports = { CAPABILITY_ROLES, CAPABILITY_LABELS, roleHasCapability, capabilitiesFor, hasFeatureAccess, canManageTeam, userHasCapability };
