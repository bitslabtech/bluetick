// WhatsappAccounts: one WhatsApp Business number per owner (database plan, Phase 5a).
//
// Release 1 (5a.1): the table is a copy of the old columns, kept in step here:
//   - at start-up, every owner is copied (syncAll), which also catches saves made by the old
//     version of the app while a deploy was switching over;
//   - after every save of a User or Settings row that touches these fields (model hooks).
// Nothing reads the table yet: senders still use services/outbound/credentials.js. Release 2
// switches the readers; release 3 removes the old columns.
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
        account = {
            source: 'settings', phoneNumberId: clean(s.metaPhoneNumberId),
            wabaId: orNull(s.metaBusinessAccountId), accessToken: clean(s.metaAccessToken),
        };
    } else if (clean(u.fbAccessToken) && clean(u.metaPhoneNumberId)) {
        account = {
            source: 'user', phoneNumberId: clean(u.metaPhoneNumberId),
            wabaId: orNull(u.wabaId), accessToken: clean(u.fbAccessToken),
        };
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
        `SELECT id FROM "Users" WHERE COALESCE("metaPhoneNumberId", '') <> ''
         UNION SELECT "userId" FROM "Settings" WHERE "userId" IS NOT NULL AND COALESCE("metaPhoneNumberId", '') <> ''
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
    accountFromSources, differences, syncOwner, syncAll, registerWhatsappAccountHooks,
    USER_FIELDS, SETTINGS_FIELDS, ACCOUNT_FIELDS,
};
