// WhatsappAccounts: one WhatsApp Business number per owner (database plan, Phase 5a).
//
// The table is the only place an owner's WhatsApp number, WABA, token and number status are kept
// (the old columns on Users and Settings were dropped in Phase 5a, last step). This file reads and writes it:
//   - readers: accountOf, keysOf, statusOf, userFieldsOf, settingsKeysOf, ownerOfNumber, ...
//   - writers: saveStatus (webhooks and the status refresh), saveManualKeys (Settings page),
//     saveSignup / disconnect (Facebook sign-up).
// An owner has at most one account: a Facebook sign-up (source 'user') or manual keys (source 'settings'),
// whichever was saved last.

const clean = (v) => String(v || '').replace(/[^\x20-\x7E]/g, '').trim();
const orNull = (v) => clean(v) || null;
const digitsOf = (v) => (String(v || '').replace(/\D/g, '') || null);

const models = () => ({
    User: require('../models/User'),
    WhatsappAccount: require('../models/WhatsappAccount'),
});

// ── Reading ─────────────────────────────────────────────────────────────────────────────────

/** The owner's WhatsappAccounts row (model instance, token decrypted on read), or null. */
async function accountOf(ownerId) {
    if (!ownerId) return null;
    const { WhatsappAccount } = models();
    return WhatsappAccount.findOne({ where: { ownerId } });
}

/**
 * The owner's WhatsApp number status in the shape the User columns have (metaTier, metaQualityRating,
 * metaVerifiedName, metaNameStatus, metaDisplayPhoneNumber, ...), from the table (all null when there is no account).
 *   hasAccount     the table has a row for this owner
 *   hasToken       a token is on file
 *   signupWabaId   the WABA id of a Facebook sign-up (null when the number uses manual keys)
 * (`user` is accepted for old callers and not used.)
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
    // No account: nothing connected, or a connection that stopped before it had a token
    return {
        hasAccount: false, hasToken: false, source: null,
        metaPhoneNumberId: null, wabaId: null, signupWabaId: null,
        metaDisplayPhoneNumber: null, metaVerifiedName: null, metaNameStatus: null, metaQualityRating: null, metaTier: null,
        metaAccountAlert: null, metaConversations24h: null, metaConversationsFetchedAt: null,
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

// The User-shaped names the webhooks and the status refresh use -> the WhatsappAccounts columns
const STATUS_COLUMNS = {
    metaPhoneNumberId: 'phoneNumberId', metaDisplayPhoneNumber: 'displayPhoneNumber', metaQualityRating: 'qualityRating',
    metaTier: 'tier', metaVerifiedName: 'verifiedName', metaNameStatus: 'nameStatus', metaAccountAlert: 'accountAlert',
    metaConversations24h: 'conversations24h', metaConversationsFetchedAt: 'conversationsFetchedAt',
};
const STATUS_FIELDS = Object.keys(STATUS_COLUMNS);

/**
 * Saves a number's status (the User-shaped names in STATUS_FIELDS; others are ignored) on the owner's account
 * row: the one place the webhooks and the status refresh write it. Returns false when nothing was saved
 * (no such field, no account, or the number already belongs to another owner).
 */
async function saveStatus(ownerId, patch) {
    const fields = Object.keys(patch || {}).filter((f) => STATUS_FIELDS.includes(f));
    if (!ownerId || !fields.length) return false;
    const row = await accountOf(ownerId);
    if (!row) return false;
    const values = {};
    for (const f of fields) {
        const v = patch[f] === undefined ? null : patch[f];
        values[STATUS_COLUMNS[f]] = f === 'metaPhoneNumberId' ? orNull(v) : v;
        if (f === 'metaDisplayPhoneNumber') values.phoneDigits = digitsOf(v);
    }
    try {
        await row.update(values);
    } catch (err) {
        const taken = err && (err.name === 'SequelizeUniqueConstraintError' || err.original?.code === '23505');
        console.error('[whatsappAccounts] Could not save the number status of owner', ownerId, '-', taken ? 'that number already belongs to another owner' : err.message);
        return false;
    }
    clearOwnerCache();
    return true;
}

/**
 * The WhatsApp fields the API puts on the user object (GET /auth/me, profile update) and in the status
 * refresh and sign-up replies, built from the table (the User row only when the owner has no row yet):
 * wabaId (the Facebook sign-up's WABA), metaPhoneNumberId and the status fields. Fields with no value are
 * null. (`user` is accepted for old callers and not used.)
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
    phoneNumberId: null, displayPhoneNumber: null, phoneDigits: null, qualityRating: null, tier: null,
    verifiedName: null, nameStatus: null, accountAlert: null, conversations24h: null, conversationsFetchedAt: null,
};

// Creates the owner's row, or changes it. The unique number index can refuse a number that is another owner's.
async function writeAccount(ownerId, values) {
    const { WhatsappAccount } = models();
    const row = await WhatsappAccount.findOne({ where: { ownerId } });
    if (row) await row.update(values);
    else await WhatsappAccount.create({ ownerId, ...values });
    clearOwnerCache();
}

/**
 * Saves the manual WhatsApp keys (Settings page). `keys` is the result of manualKeysPatch:
 *   - number and token both present: saved as the owner's account (source 'settings'; the number status is
 *     kept when it is the same number, cleared when it changed)
 *   - all three empty: the manual keys are cleared, which removes the account unless it came from a
 *     Facebook sign-up
 * Returns the account row, or null when none is left.
 */
async function saveManualKeys(ownerId, keys) {
    const k = keys || {};
    const phone = clean(k.metaPhoneNumberId), token = clean(k.metaAccessToken), waba = orNull(k.metaBusinessAccountId);
    const row = await accountOf(ownerId);
    if (!phone && !token && !waba) {
        if (row && row.source === 'settings') { await row.destroy(); clearOwnerCache(); return null; }
        return row;
    }
    if (!phone || !token) return row; // a part of the keys is never stored (decision 14 Dec 2026)
    const sameNumber = !!row && clean(row.phoneNumberId) === phone;
    const sameToken = sameNumber && clean(row.accessToken) === token;
    if (sameToken && (row.wabaId || null) === waba) return row;
    await writeAccount(ownerId, {
        ...(sameNumber ? {} : NO_STATUS), // another number starts without the old number's status
        source: sameToken ? row.source : 'settings',
        phoneNumberId: phone, wabaId: waba, accessToken: token,
    });
    return accountOf(ownerId);
}

/**
 * Saves a finished Facebook sign-up (routes/whatsappAuth.js exchange-token) as the owner's account (source
 * 'user'): the token, the WABA and the number with its status (`status`, the STATUS_FIELDS names; fields left out
 * are cleared, as a new sign-up starts from nothing). The Meta business stays on the User row. A WABA or Meta
 * business the sign-up could not find keeps the old one; a number it could not find keeps the old number.
 * Returns { id, wabaId, metaPhoneNumberId, metaBusinessId }, or null when the owner is not found.
 */
async function saveSignup(ownerId, { accessToken, wabaId, businessId, status }) {
    const { User } = models();
    const user = await User.findByPk(ownerId, { attributes: ['id', 'metaBusinessId'] });
    if (!user) return null;
    if (businessId) { user.metaBusinessId = businessId; await user.save({ fields: ['metaBusinessId'] }); }
    const row = await accountOf(ownerId);
    const st = status || {};
    const phone = orNull(st.metaPhoneNumberId) || row?.phoneNumberId || null;
    const values = {
        source: 'user', accessToken: clean(accessToken), wabaId: orNull(wabaId) || row?.wabaId || null,
        ...NO_STATUS, phoneNumberId: phone,
    };
    for (const f of STATUS_FIELDS) {
        if (f === 'metaPhoneNumberId' || st[f] === undefined) continue;
        values[STATUS_COLUMNS[f]] = st[f];
    }
    if (st.metaDisplayPhoneNumber !== undefined) values.phoneDigits = digitsOf(st.metaDisplayPhoneNumber);
    await writeAccount(ownerId, values);
    return { id: user.id, wabaId: values.wabaId, metaPhoneNumberId: phone, metaBusinessId: user.metaBusinessId || null };
}

/** Disconnects WhatsApp: the account (token, WABA, number, status) and the Meta business are removed. Returns false when the owner is not found. */
async function disconnect(ownerId) {
    const { User, WhatsappAccount } = models();
    const user = await User.findByPk(ownerId, { attributes: ['id', 'metaBusinessId'] });
    if (!user) return false;
    await WhatsappAccount.destroy({ where: { ownerId } });
    user.metaBusinessId = null;
    await user.save({ fields: ['metaBusinessId'] });
    clearOwnerCache();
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

// ── Cache hooks ─────────────────────────────────────────────────────────────────────────────
// Whenever an account row changes in this process, the number caches (webhook owner lookup, API-to-API
// number guard) are dropped. Another API process can lag by up to a minute.
let registered = false;

function registerWhatsappAccountHooks() {
    if (registered) return;
    registered = true;
    const { WhatsappAccount } = models();
    const { clearApiNumberCache } = require('../utils/apiNumberGuard');
    const clear = () => { clearOwnerCache(); clearApiNumberCache(); };
    for (const hook of ['afterSave', 'afterDestroy', 'afterBulkUpdate', 'afterBulkDestroy']) {
        WhatsappAccount.addHook(hook, 'whatsappAccountCaches', clear);
    }
}

module.exports = {
    accountOf, keysOf, otherOwnerOfNumber, accountsOfWaba, statusOf, userFieldsOf, settingsKeysOf,
    saveStatus, manualKeysPatch, saveManualKeys, saveSignup, disconnect, ownerOfNumber, clearOwnerCache,
    registerWhatsappAccountHooks, STATUS_FIELDS,
};
