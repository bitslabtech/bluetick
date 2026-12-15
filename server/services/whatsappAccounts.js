// WhatsappAccounts: one WhatsApp Business number per owner (database plan, Phase 5a).
//
// Release 1 (5a.1): the table is a copy of the old columns, kept in step here:
//   - at start-up, every owner is copied (syncAll), which also catches saves made by the old
//     version of the app while a deploy was switching over;
//   - after every save of a User or Settings row that touches these fields (model hooks).
// Release 2 (5a.2) moves the readers: credentials.js and the webhook's number lookup first.
// Release 3 moves the writers and removes the old columns.
//
// The rule is the one credentials.js uses today: manual keys in Settings win; otherwise the
// Facebook sign-up fields on Users. Number status (display number, verified name, quality, tier,
// alert, 24-hour conversations) is only kept on Users, so it is copied only when the User row
// describes the same number (or has none).
//
// A copy problem never fails the save that triggered it: it is logged, and the check script
// (scripts/db-reports/check-whatsapp-accounts.js) reports any difference.

const USER_FIELDS = [
    'fbAccessToken', 'wabaId', 'metaPhoneNumberId', 'metaDisplayPhoneNumber', 'metaQualityRating', 'metaTier',
    'metaVerifiedName', 'metaNameStatus', 'metaAccountAlert', 'metaConversations24h', 'metaConversationsFetchedAt',
];
const SETTINGS_FIELDS = ['metaPhoneNumberId', 'metaAccessToken', 'metaBusinessAccountId', 'webhookVerifyToken'];

// Copied columns, in the order the check script compares them
const ACCOUNT_FIELDS = [
    'source', 'phoneNumberId', 'wabaId', 'accessToken', 'webhookVerifyToken', 'displayPhoneNumber', 'phoneDigits',
    'verifiedName', 'nameStatus', 'qualityRating', 'tier', 'accountAlert', 'conversations24h', 'conversationsFetchedAt',
];

const clean = (v) => String(v || '').replace(/[^\x20-\x7E]/g, '').trim();
const orNull = (v) => clean(v) || null;
const digitsOf = (v) => (String(v || '').replace(/\D/g, '') || null);

const models = () => ({
    User: require('../models/User'),
    Settings: require('../models/Settings'),
    WhatsappAccount: require('../models/WhatsappAccount'),
});

/**
 * The account row an owner should have, from their User and Settings rows (model instances or
 * plain objects with the same fields, tokens already decrypted). null = no WhatsApp account.
 */
function accountFromSources(user, settings) {
    const u = user || {};
    const s = settings || {};
    let account = null;
    if (clean(s.metaAccessToken) && clean(s.metaPhoneNumberId)) {
        // A Facebook sign-up copies its token and number into Settings; a Settings copy equal to the sign-up IS
        // the sign-up, so it keeps source 'user' (and the sign-up's WABA).
        const fromSignup = clean(u.fbAccessToken) === clean(s.metaAccessToken) && clean(u.metaPhoneNumberId) === clean(s.metaPhoneNumberId);
        account = {
            source: fromSignup ? 'user' : 'settings', phoneNumberId: clean(s.metaPhoneNumberId),
            wabaId: orNull(fromSignup ? (u.wabaId || s.metaBusinessAccountId) : s.metaBusinessAccountId), accessToken: clean(s.metaAccessToken),
        };
    } else if (clean(u.fbAccessToken) && clean(u.metaPhoneNumberId)) {
        account = {
            source: 'user', phoneNumberId: clean(u.metaPhoneNumberId),
            wabaId: orNull(u.wabaId), accessToken: clean(u.fbAccessToken),
        };
    } else if (clean(u.fbAccessToken) && clean(u.wabaId)) {
        // A Facebook sign-up that stopped before a number was chosen: token and WABA, no number (migration 0010)
        account = { source: 'user', phoneNumberId: null, wabaId: clean(u.wabaId), accessToken: clean(u.fbAccessToken) };
    } else if (clean(s.metaAccessToken) && clean(s.metaBusinessAccountId)) {
        account = { source: 'settings', phoneNumberId: null, wabaId: clean(s.metaBusinessAccountId), accessToken: clean(s.metaAccessToken) };
    }
    if (!account) return null;

    const sameNumber = !clean(u.metaPhoneNumberId) || clean(u.metaPhoneNumberId) === account.phoneNumberId;
    const status = (v) => (sameNumber && v !== undefined && v !== '' ? v : null);
    return {
        ...account,
        webhookVerifyToken: orNull(s.webhookVerifyToken),
        displayPhoneNumber: status(u.metaDisplayPhoneNumber),
        phoneDigits: sameNumber ? digitsOf(u.metaDisplayPhoneNumber) : null,
        verifiedName: status(u.metaVerifiedName),
        nameStatus: status(u.metaNameStatus),
        qualityRating: status(u.metaQualityRating),
        tier: status(u.metaTier),
        accountAlert: status(u.metaAccountAlert),
        conversations24h: sameNumber && Number.isInteger(u.metaConversations24h) ? u.metaConversations24h : null,
        conversationsFetchedAt: status(u.metaConversationsFetchedAt),
    };
}

// Same value? Dates by time, JSON by content; the token through the model, so it is compared
// decrypted (encrypting gives a different text every time).
const comparable = (v) => {
    if (v === undefined || v === null || v === '') return null;
    if (v instanceof Date) return v.getTime();
    if (typeof v === 'string' && /^\d{4}-\d\d-\d\dT/.test(v) && !Number.isNaN(Date.parse(v))) return Date.parse(v);
    if (typeof v === 'object') return JSON.stringify(v);
    return v;
};
/** The fields of `want` that differ from the row (a model instance or plain object). */
function differences(row, want) {
    const diff = {};
    for (const f of ACCOUNT_FIELDS) {
        const have = typeof row.get === 'function' ? row.get(f) : row[f];
        const next = want[f] === undefined ? null : want[f];
        if (comparable(have) !== comparable(next)) diff[f] = next;
    }
    return diff;
}

/** Make the owner's WhatsappAccounts row match their User and Settings rows. Never throws. */
async function syncOwner(ownerId) {
    if (!ownerId) return 'skipped';
    try {
        const { User, Settings, WhatsappAccount } = models();
        const [user, settings] = await Promise.all([
            User.findByPk(ownerId, { attributes: ['id', ...USER_FIELDS] }),
            Settings.findOne({ where: { userId: ownerId }, attributes: ['id', 'userId', ...SETTINGS_FIELDS] }),
        ]);
        const want = user ? accountFromSources(user, settings) : null;
        const row = await WhatsappAccount.findOne({ where: { ownerId } });
        clearOwnerCache();
        if (!want) {
            if (row) { await row.destroy(); return 'removed'; }
            return 'none';
        }
        if (row) {
            const diff = differences(row, want);
            if (!Object.keys(diff).length) return 'same';
            await row.update(diff);
            return 'updated';
        }
        await WhatsappAccount.create({ ownerId, ...want });
        return 'created';
    } catch (err) {
        const taken = err && (err.name === 'SequelizeUniqueConstraintError' || err.original?.code === '23505');
        console.error('[whatsappAccounts] Could not copy the WhatsApp account of owner', ownerId, '-',
            taken ? 'its number already belongs to another owner (listed by scripts/db-reports/check-whatsapp-accounts.js)' : err.message);
        return taken ? 'number taken' : 'failed';
    }
}

/** Copy every owner that has a number in either place, and remove rows whose owner has none. */
async function syncAll({ log = console } = {}) {
    const { sequelize } = require('../config/database');
    const ids = await sequelize.query(
        `SELECT id FROM "Users" WHERE COALESCE("metaPhoneNumberId", '') <> '' OR COALESCE("wabaId", '') <> ''
         UNION SELECT "userId" FROM "Settings" WHERE "userId" IS NOT NULL
               AND (COALESCE("metaPhoneNumberId", '') <> '' OR COALESCE("metaBusinessAccountId", '') <> '')
         UNION SELECT "ownerId" FROM "WhatsappAccounts"`,
        { type: sequelize.QueryTypes.SELECT });
    const counts = {};
    for (const { id } of ids) {
        const r = await syncOwner(id);
        counts[r] = (counts[r] || 0) + 1;
    }
    log.log(`[whatsappAccounts] Start-up copy: ${ids.length} owners checked`, JSON.stringify(counts));
    return counts;
}

// ── Reading (release 2, 5a.2) ───────────────────────────────────────────────────────────────
// Readers use the table. If an owner who should have a row has none (a copy that failed), the
// caller falls back to the old columns, logs it and asks for a copy, so a missed copy can never
// stop messages. Release 3 removes the fallback together with the old columns.

/** The owner's WhatsappAccounts row (model instance, token decrypted on read), or null. */
async function accountOf(ownerId) {
    if (!ownerId) return null;
    const { WhatsappAccount } = models();
    return WhatsappAccount.findOne({ where: { ownerId } });
}

/**
 * The owner's WhatsApp number status in the shape the User columns have (metaTier, metaQualityRating,
 * metaVerifiedName, metaNameStatus, metaDisplayPhoneNumber, ...), from the table, or from the User row
 * when the owner has no row (a partial Facebook sign-up, or a copy that failed). Phase 5a.3.
 *   hasAccount     the table has a row for this owner
 *   hasToken       a token is on file (the row's, or the User's Facebook sign-up token)
 *   signupWabaId   the WABA id of a Facebook sign-up (null when the number uses manual keys)
 * `user` may be a User row the caller already loaded (needs the USER_FIELDS), to save a query.
 */
async function statusOf(ownerId, user) {
    if (!ownerId) return null;
    const row = await accountOf(ownerId);
    if (row) {
        return {
            hasAccount: true, hasToken: true, source: row.source,
            metaPhoneNumberId: row.phoneNumberId, wabaId: row.wabaId,
            signupWabaId: row.source === 'user' ? row.wabaId : null,
            metaDisplayPhoneNumber: row.displayPhoneNumber, metaVerifiedName: row.verifiedName,
            metaNameStatus: row.nameStatus, metaQualityRating: row.qualityRating, metaTier: row.tier,
            metaAccountAlert: row.accountAlert, metaConversations24h: row.conversations24h,
            metaConversationsFetchedAt: row.conversationsFetchedAt,
        };
    }
    const u = user && user.metaPhoneNumberId !== undefined ? user
        : await models().User.findByPk(ownerId, { attributes: ['id', ...USER_FIELDS] });
    if (!u) return null;
    return {
        hasAccount: false, hasToken: !!u.fbAccessToken, source: null,
        metaPhoneNumberId: u.metaPhoneNumberId || null, wabaId: u.wabaId || null, signupWabaId: u.wabaId || null,
        metaDisplayPhoneNumber: u.metaDisplayPhoneNumber, metaVerifiedName: u.metaVerifiedName,
        metaNameStatus: u.metaNameStatus, metaQualityRating: u.metaQualityRating, metaTier: u.metaTier,
        metaAccountAlert: u.metaAccountAlert, metaConversations24h: u.metaConversations24h,
        metaConversationsFetchedAt: u.metaConversationsFetchedAt,
    };
}

/**
 * The Settings columns to write when the owner saves the manual WhatsApp keys (Settings page), or null
 * to leave the keys as they are. `current` has the saved metaPhoneNumberId, metaAccessToken and
 * metaBusinessAccountId; `keys` has phoneNumberId, accessToken and wabaId as sent (undefined = not sent,
 * and a masked token is passed as undefined). Whitespace is removed from what was sent.
 *   - number and token both present: saved (the account can send)
 *   - all three empty: saved, which disconnects the manual keys
 *   - anything in between (a part of the keys): left as they were, since the table holds one complete
 *     account per owner and nothing can send from a part (decision 14 Dec 2026)
 */
function manualKeysPatch(current, keys) {
    const cur = current || {};
    const k = keys || {};
    const pick = (given, have) => (given === undefined ? have : String(given).replace(/\s/g, ''));
    const next = {
        metaPhoneNumberId: pick(k.phoneNumberId, cur.metaPhoneNumberId),
        metaAccessToken: pick(k.accessToken, cur.metaAccessToken),
        metaBusinessAccountId: pick(k.wabaId, cur.metaBusinessAccountId),
    };
    if (next.metaPhoneNumberId && next.metaAccessToken) return next;
    if (!next.metaPhoneNumberId && !next.metaAccessToken && !next.metaBusinessAccountId) return next;
    return null;
}

const STATUS_FIELDS = [
    'metaPhoneNumberId', 'metaDisplayPhoneNumber', 'metaQualityRating', 'metaTier', 'metaVerifiedName',
    'metaNameStatus', 'metaAccountAlert', 'metaConversations24h', 'metaConversationsFetchedAt',
];

/**
 * Saves a number's status (the User-shaped names in STATUS_FIELDS; others are ignored): the one place the
 * webhooks and the status refresh write it. Until the old columns are dropped (Phase 5a.3, last step) it
 * writes them, and the save hook copies the change to the table before this returns; then only this
 * function changes. Returns false when nothing was saved.
 */
async function saveStatus(ownerId, patch) {
    const fields = Object.keys(patch || {}).filter((f) => STATUS_FIELDS.includes(f));
    if (!ownerId || !fields.length) return false;
    const user = await models().User.findByPk(ownerId, { attributes: ['id', ...USER_FIELDS] });
    if (!user) return false;
    for (const f of fields) user.set(f, patch[f] === undefined ? null : patch[f]);
    await user.save({ fields });
    return true;
}

/**
 * The WhatsApp fields the API puts on the user object (GET /auth/me, profile update) and in the status
 * refresh and sign-up replies, built from the table (the User row only when the owner has no row yet):
 * wabaId (the Facebook sign-up's WABA), metaPhoneNumberId and the status fields. Fields with no value are
 * null. `user` may be a User row the caller already loaded (needs the USER_FIELDS).
 */
async function userFieldsOf(ownerId, user) {
    const s = await statusOf(ownerId, user);
    if (!s) return {};
    return {
        wabaId: s.signupWabaId || null,
        metaPhoneNumberId: s.metaPhoneNumberId || null,
        metaDisplayPhoneNumber: s.metaDisplayPhoneNumber ?? null,
        metaQualityRating: s.metaQualityRating ?? null,
        metaTier: s.metaTier ?? null,
        metaVerifiedName: s.metaVerifiedName ?? null,
        metaNameStatus: s.metaNameStatus ?? null,
        metaAccountAlert: s.metaAccountAlert ?? null,
        metaConversations24h: s.metaConversations24h ?? null,
        metaConversationsFetchedAt: s.metaConversationsFetchedAt ?? null,
    };
}

/**
 * The three manual-key fields of the Settings page, from the table when the owner has an account: the
 * number, the WABA and the token (`maskToken` shortens it for the client). Returns {} when there is no row,
 * so the caller keeps what it has.
 */
async function settingsKeysOf(ownerId, maskToken) {
    const row = await accountOf(ownerId);
    if (!row) return {};
    return {
        metaPhoneNumberId: row.phoneNumberId || '',
        metaBusinessAccountId: row.wabaId || '',
        metaAccessToken: row.accessToken ? (maskToken ? maskToken(row.accessToken) : row.accessToken) : '',
    };
}

/**
 * The owner's keys as the Settings routes name them ({ metaPhoneNumberId, metaAccessToken,
 * metaBusinessAccountId }, token readable), from the table; empty strings when there is no row. Phase 5a.3.
 */
async function keysOf(ownerId) {
    const row = await accountOf(ownerId);
    return {
        metaPhoneNumberId: row?.phoneNumberId || '',
        metaAccessToken: row?.accessToken || '',
        metaBusinessAccountId: row?.wabaId || '',
    };
}

const NO_STATUS = {
    metaPhoneNumberId: null, metaDisplayPhoneNumber: null, metaQualityRating: null, metaTier: null,
    metaVerifiedName: null, metaNameStatus: null, metaAccountAlert: null,
};

/**
 * Saves a finished Facebook sign-up (routes/whatsappAuth.js exchange-token): the token, WABA and Meta business
 * on the owner, the number's status (`status`, the STATUS_FIELDS names; fields left out are cleared, as a new
 * sign-up starts from nothing), and the token, number and WABA copied into Settings, which is what a sign-up has
 * always done. A WABA or Meta business the sign-up could not find keeps the old one; a number it could not find
 * leaves the Settings number as it was. Returns the saved User row. Until the old columns are dropped
 * (Phase 5a.3, last step) it writes them, and the table is copied before this returns.
 */
async function saveSignup(ownerId, { accessToken, wabaId, businessId, status }) {
    const { User, Settings } = models();
    const user = await User.findByPk(ownerId);
    if (!user) return null;
    const next = { ...NO_STATUS };
    for (const f of STATUS_FIELDS) if (status && status[f] !== undefined) next[f] = status[f];
    user.set(next);
    user.fbAccessToken = accessToken;
    user.wabaId = wabaId || user.wabaId || null;
    user.metaBusinessId = businessId || user.metaBusinessId || null;
    await user.save();
    try {
        const { findOrCreateRow } = require('../utils/findOrCreateRow');
        const [settings] = await findOrCreateRow(Settings, { where: { userId: ownerId }, defaults: { userId: ownerId } });
        settings.metaAccessToken = accessToken;
        if (user.metaPhoneNumberId) settings.metaPhoneNumberId = user.metaPhoneNumberId;
        if (wabaId) settings.metaBusinessAccountId = wabaId;
        await settings.save();
    } catch (err) {
        console.error('[whatsappAccounts] Sign-up saved, but the Settings copy failed:', err.message);
    }
    return user;
}

/** Disconnects WhatsApp: the sign-up fields, the status and the manual keys are all cleared. Returns false when the owner is not found. */
async function disconnect(ownerId) {
    const { User } = models();
    const user = await User.findByPk(ownerId);
    if (!user) return false;
    user.set({ ...NO_STATUS, fbAccessToken: null, wabaId: null, metaBusinessId: null });
    await user.save();
    return true;
}

/** Clears the manual keys in Settings (after a disconnect). Returns whether a Settings row existed. */
async function clearManualKeys(ownerId) {
    const { Settings } = models();
    const settings = await Settings.findOne({ where: { userId: ownerId } });
    if (!settings) return false;
    settings.metaAccessToken = '';
    settings.metaPhoneNumberId = '';
    settings.metaBusinessAccountId = '';
    await settings.save();
    return true;
}

// Number -> owner, read on every webhook event: kept a minute, and dropped when an account changes
const OWNER_CACHE_MS = 60 * 1000;
const ownerCache = new Map();
const clearOwnerCache = () => ownerCache.clear();

/** The owner of another account (not `exceptOwnerId`) that has this phone number connected, or null. */
async function otherOwnerOfNumber(phoneNumberId, exceptOwnerId) {
    const id = clean(phoneNumberId);
    if (!id) return null;
    const { Op } = require('sequelize');
    const row = await models().WhatsappAccount.findOne({
        where: { phoneNumberId: id, ownerId: { [Op.ne]: exceptOwnerId } }, attributes: ['ownerId'],
    });
    return row ? row.ownerId : null;
}

/** The accounts (model instances, token decrypted) that use this WhatsApp Business Account id and have a number. */
async function accountsOfWaba(wabaId) {
    const id = clean(wabaId);
    if (!id) return [];
    const { Op } = require('sequelize');
    return models().WhatsappAccount.findAll({ where: { wabaId: id, phoneNumberId: { [Op.ne]: null } } });
}

/** The owner of a phone number id (or of a WABA id when no number matches), or null. */
async function ownerOfNumber(phoneNumberId, wabaId) {
    const num = clean(phoneNumberId), waba = clean(wabaId);
    if (!num && !waba) return null;
    const key = `${num}|${waba}`;
    const hit = ownerCache.get(key);
    if (hit && hit.at > Date.now() - OWNER_CACHE_MS) return hit.ownerId;
    const { WhatsappAccount } = models();
    let row = num ? await WhatsappAccount.findOne({ where: { phoneNumberId: num }, attributes: ['ownerId'] }) : null;
    // A WABA can hold several numbers; only an unambiguous one is used, as the old lookup took the first
    if (!row && waba) {
        const rows = await WhatsappAccount.findAll({ where: { wabaId: waba }, attributes: ['ownerId'], limit: 2 });
        if (rows.length === 1) row = rows[0];
    }
    const ownerId = row ? row.ownerId : null;
    if (ownerId) ownerCache.set(key, { ownerId, at: Date.now() });
    return ownerId;
}

/** For callers that fell back to the old columns: log it once per owner and copy in the background. */
const reportedMissing = new Set();
function reportMissingRow(ownerId, where) {
    if (!ownerId) return;
    if (!reportedMissing.has(ownerId)) {
        reportedMissing.add(ownerId);
        console.warn(`[whatsappAccounts] No WhatsappAccounts row for owner ${ownerId} (${where}): used the old columns and copying now.`);
    }
    syncOwner(ownerId).catch(() => {});
}

// ── Save hooks ──────────────────────────────────────────────────────────────────────────────
let registered = false;

function registerWhatsappAccountHooks() {
    if (registered) return;
    registered = true;
    const { User, Settings } = models();

    // After the commit when the save is in a transaction, so the copy reads what was saved
    const later = (options, fn) => {
        if (options && options.transaction && typeof options.transaction.afterCommit === 'function') {
            options.transaction.afterCommit(() => { fn(); });
            return undefined;
        }
        return fn();
    };
    const touches = (row, options, fields) => {
        const saved = (options && Array.isArray(options.fields)) ? options.fields
            : (row && typeof row.changed === 'function' && Array.isArray(row.changed()) ? row.changed() : []);
        return fields.some((f) => saved.includes(f));
    };
    const ownersOfWhere = async (Model, where, key) => {
        if (!where) return [];
        if (typeof where[key] === 'string') return [where[key]];
        const rows = await Model.findAll({ where, attributes: [key], raw: true });
        return rows.map((r) => r[key]).filter(Boolean);
    };
    const bulk = (Model, key, fields) => async (options) => {
        const attrs = (options && options.attributes) || {};
        if (!fields.some((f) => Object.prototype.hasOwnProperty.call(attrs, f))) return;
        try {
            const owners = await ownersOfWhere(Model, options && options.where, key);
            await later(options, () => Promise.all(owners.map(syncOwner)));
        } catch (err) {
            console.error('[whatsappAccounts] Could not copy after a bulk change -', err.message);
        }
    };

    for (const hook of ['afterCreate', 'afterUpdate']) {
        User.addHook(hook, 'whatsappAccounts', (u, options) => (
            touches(u, options, USER_FIELDS) ? later(options, () => syncOwner(u.id)) : undefined));
        Settings.addHook(hook, 'whatsappAccounts', (s, options) => (
            touches(s, options, SETTINGS_FIELDS) ? later(options, () => syncOwner(s.userId)) : undefined));
    }
    User.addHook('afterBulkUpdate', 'whatsappAccounts', bulk(User, 'id', USER_FIELDS));
    Settings.addHook('afterBulkUpdate', 'whatsappAccounts', bulk(Settings, 'userId', SETTINGS_FIELDS));
    // A Settings row removed (account deletion): the owner may still have a Facebook sign-up number
    Settings.addHook('beforeBulkDestroy', 'whatsappAccounts', async (options) => {
        try { options.__waOwners = await ownersOfWhere(Settings, options.where, 'userId'); } catch { options.__waOwners = []; }
    });
    Settings.addHook('afterBulkDestroy', 'whatsappAccounts', (options) => later(options, () => Promise.all((options.__waOwners || []).map(syncOwner))));
    Settings.addHook('afterDestroy', 'whatsappAccounts', (s, options) => later(options, () => syncOwner(s.userId)));
    // A deleted user's row goes with it (ON DELETE CASCADE)
}

module.exports = {
    accountOf, keysOf, otherOwnerOfNumber, accountsOfWaba, statusOf, userFieldsOf, settingsKeysOf, saveStatus, manualKeysPatch, saveSignup, disconnect, clearManualKeys, ownerOfNumber, reportMissingRow, clearOwnerCache,
    accountFromSources, differences, syncOwner, syncAll, registerWhatsappAccountHooks,
    USER_FIELDS, SETTINGS_FIELDS, ACCOUNT_FIELDS,
};
