/**
 * Runs on server start: encrypts any stored secrets still at rest in a weaker form, so turning on
 * TOKEN_ENCRYPTION_KEY needs only "set the key and redeploy". Part of #29 (one unified AES-256-GCM
 * scheme for every stored secret).
 *
 * Covers:
 *  - Plain-text access-token string columns: Settings.metaAccessToken, User.fbAccessToken (raw-SQL pass).
 *  - User.metaAdsToken: legacy AES-CBC (or plain) -> AES-GCM (model pass, decrypt-verify-then-write).
 *  - JSON secret blobs: Settings.paymentGateways gateway secrets, Settings.smtpConfig.pass,
 *    User.capiConfig.accessToken, WaStore.paymentConfig gateway secrets (model pass).
 *
 * Guarantees:
 *  - Does nothing without TOKEN_ENCRYPTION_KEY.
 *  - Idempotent: already-encrypted values ("enc:v1:...") are skipped, so later restarts are no-ops.
 *  - Each value must decrypt back to the original before it is written.
 *  - Never throws: a failure is logged and the server keeps running with the existing value.
 */
const { Op } = require('sequelize');
const {
    encryptSecret, decryptSecret, isEncryptedSecret, isLegacyCbc, legacyCbcDecrypt,
    jsonHasUnencryptedSecret, PREFIX,
    SECRET_JSON_COLUMNS,
} = require('../utils/secretBox');

const tableOf = (model) => { const t = model.getTableName(); return typeof t === 'string' ? t : t.tableName; };

// ── Pass 1: plain-text token string columns (efficient raw SQL, unchanged) ─────────────────────
async function encryptPlainStringColumns(db, models) {
    const columns = [
        { table: tableOf(models?.Settings || require('../models/Settings')), column: 'metaAccessToken' },
        { table: tableOf(models?.User || require('../models/User')), column: 'fbAccessToken' },
        { table: 'WhatsappAccounts', column: 'accessToken' }, // copy of the two above (Phase 5a)
    ];
    let encrypted = 0, failed = 0;
    for (const { table, column } of columns) {
        try {
            const rows = await db.query(
                `SELECT id, "${column}" AS v FROM "${table}" WHERE "${column}" IS NOT NULL AND "${column}" <> '' AND "${column}" NOT LIKE :prefix`,
                { replacements: { prefix: `${PREFIX}%` }, type: db.QueryTypes.SELECT },
            );
            for (const { id, v } of rows) {
                const next = encryptSecret(v);
                if (!isEncryptedSecret(next) || decryptSecret(next) !== v) { failed += 1; continue; }
                await db.query(
                    `UPDATE "${table}" SET "${column}" = :next WHERE id = :id AND "${column}" = :v`,
                    { replacements: { next, id, v } },
                );
                encrypted += 1;
            }
        } catch (e) {
            failed += 1;
            console.error(`[SECRETS] Could not encrypt stored tokens in ${table}.${column}:`, e.message);
        }
    }
    return { encrypted, failed };
}

// ── Pass 2: metaAdsToken (legacy AES-CBC or plain -> GCM), decrypt-verify-then-write ───────────
async function encryptMetaAdsTokens(models) {
    // Use the caller-supplied model when a models object is given; only fall back to require()
    // when no models object was passed at all (production boot). Skip anything that isn't a
    // usable Sequelize model so a partial/stub models object can't be counted as a failure.
    const User = models?.User || (models ? null : require('../models/User'));
    if (!User || typeof User.findAll !== 'function') return { encrypted: 0, failed: 0 };
    let encrypted = 0, failed = 0;
    try {
        const users = await User.findAll({
            where: { metaAdsToken: { [Op.ne]: null } },
            attributes: ['id', 'metaAdsToken'],
        });
        for (const u of users) {
            const raw = u.getDataValue('metaAdsToken');
            if (!raw || isEncryptedSecret(raw)) continue; // empty or already GCM
            let plain;
            if (isLegacyCbc(raw)) {
                plain = legacyCbcDecrypt(raw);
                if (plain === null) { // undecryptable with ENCRYPTION_KEY/JWT_SECRET — never overwrite it
                    failed += 1;
                    console.error(`[SECRETS] metaAdsToken for user ${u.id} could not be decrypted (legacy key mismatch); left as-is.`);
                    continue;
                }
            } else {
                plain = raw; // stored as plain text
            }
            const enc = encryptSecret(plain);
            if (!isEncryptedSecret(enc) || decryptSecret(enc) !== plain) { failed += 1; continue; }
            u.setDataValue('metaAdsToken', enc);
            await u.save({ fields: ['metaAdsToken'] });
            encrypted += 1;
        }
    } catch (e) {
        failed += 1;
        console.error('[SECRETS] Could not migrate metaAdsToken values:', e.message);
    }
    return { encrypted, failed };
}

// ── Pass 3: JSON secret blobs (re-save via the model's own encryptedJsonAttribute setter) ──────
async function encryptJsonSecretColumns(models) {
    let encrypted = 0, failed = 0;
    for (const { model, column, paths } of SECRET_JSON_COLUMNS) {
        // Same rule as pass 2: respect a supplied models object, require() only when none was
        // given, and skip anything that isn't a usable Sequelize model.
        const Model = models?.[model] || (models ? null : require(`../models/${model}`));
        if (!Model || typeof Model.findAll !== 'function') continue;
        try {
            const rows = await Model.findAll({ attributes: ['id', column] });
            for (const row of rows) {
                const rawBlob = row.getDataValue(column);
                if (!jsonHasUnencryptedSecret(rawBlob, paths)) continue; // nothing plain to encrypt
                // getter decrypts (plain stays plain), setter re-encrypts every secret path.
                row[column] = row[column];
                row.changed(column, true);
                await row.save({ fields: [column] });
                encrypted += 1;
            }
        } catch (e) {
            failed += 1;
            console.error(`[SECRETS] Could not encrypt JSON secrets in ${model}.${column}:`, e.message);
        }
    }
    return { encrypted, failed };
}

async function encryptStoredTokens({ sequelize, models } = {}) {
    const key = process.env.TOKEN_ENCRYPTION_KEY;
    if (!key || key.trim().length < 16) return { skipped: true, encrypted: 0 };

    const db = sequelize || require('../config/database').sequelize;

    let encrypted = 0, failed = 0;
    for (const pass of [
        () => encryptPlainStringColumns(db, models),
        () => encryptMetaAdsTokens(models),
        () => encryptJsonSecretColumns(models),
    ]) {
        const r = await pass();
        encrypted += r.encrypted; failed += r.failed;
    }

    if (encrypted || failed) {
        console.log(`[SECRETS] Encrypted ${encrypted} stored secret(s) at rest${failed ? `, ${failed} failed (left unchanged)` : ''}`);
    }
    return { skipped: false, encrypted, failed };
}

module.exports = { encryptStoredTokens };
