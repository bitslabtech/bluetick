/**
 * The user rows the sign-in check needs on every API request (plan section 3.1, Phase 3).
 *
 * Before: every request loaded the whole 65-column Users row (9 JSON columns), and a second one for a
 * team member's workspace owner. Now: only the columns the check reads, kept for a few seconds per user.
 *
 * The cache is cleared the moment a user changes through the User model (save, update, delete, and the
 * bulk versions), so a suspension, deletion, password change ("log out everywhere"), plan or team change
 * still applies on the very next request in this process. Nothing writes Users with raw SQL. With more than
 * one API process, another process can lag by at most the TTL (5 s); move this to Redis then.
 *
 * AUTH_USER_CACHE_MS: TTL in ms (default 5000; 0 turns the cache off). Off under Jest (NODE_ENV=test)
 * unless set, so tests that change a stubbed user between requests see the change.
 */
const User = require('../models/User');

// Every column middleware/auth.js reads, for the signed-in user and for a team member's owner.
const AUTH_USER_ATTRIBUTES = [
    'id', 'status', 'deletionScheduledFor', 'sessionsRevokedAt', 'isAdmin',
    'parentUserId', 'teamRole', 'teamPermissions', 'teamPolicy', 'teamMemberDisabled',
    'plan', 'planId', 'planStatus', 'planExpiry',
    'extraTopupTeamMembers', 'teamMemberTopupExpiry', 'lastSeenRoadmapAt',
    'name', 'company',
];

const ttlMs = () => {
    const raw = process.env.AUTH_USER_CACHE_MS;
    if (raw !== undefined && raw !== '') return Math.max(0, parseInt(raw, 10) || 0);
    return process.env.NODE_ENV === 'test' ? 0 : 5000;
};
const MAX_ENTRIES = 10000;

const cache = new Map(); // id -> { row, at }

function invalidate(id) { if (id) cache.delete(String(id)); }
function clear() { cache.clear(); }

/** The user's row (plain object, only AUTH_USER_ATTRIBUTES), or null if there is no such user. */
async function getAuthUser(id) {
    const ttl = ttlMs();
    const key = String(id);
    if (ttl > 0) {
        const hit = cache.get(key);
        if (hit && Date.now() - hit.at < ttl) return hit.row && structuredClone(hit.row);
    }
    const found = await User.findByPk(id, { attributes: AUTH_USER_ATTRIBUTES });
    const row = found ? (typeof found.get === 'function' ? found.get({ plain: true }) : found) : null;
    if (ttl > 0) {
        if (cache.size >= MAX_ENTRIES) cache.clear(); // simple bound; refills in a few seconds
        cache.set(key, { row, at: Date.now() });
        return row && structuredClone(row);
    }
    return row;
}

// Clear on every change made through the model. (Guarded so tests that stub the User model still load.)
if (typeof User.addHook === 'function') {
    // Inside a transaction, clear again after the commit: a request in between could re-cache the old row.
    const afterCommitToo = (options, fn) => { fn(); options?.transaction?.afterCommit?.(fn); };
    for (const hook of ['afterSave', 'afterUpdate', 'afterDestroy']) {
        User.addHook(hook, 'authUserCacheInvalidate', (user, options) => afterCommitToo(options, () => invalidate(user && user.id)));
    }
    for (const hook of ['afterBulkUpdate', 'afterBulkDestroy', 'afterBulkCreate']) {
        User.addHook(hook, 'authUserCacheClear', (arg1, arg2) => afterCommitToo(arg2 || arg1, clear));
    }
}

module.exports = { getAuthUser, invalidate, clear, AUTH_USER_ATTRIBUTES };
