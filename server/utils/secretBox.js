/**
 * Encryption at rest for ALL stored secrets — the single, canonical scheme (#29).
 *
 * Canonical format: "enc:v1:<iv>:<tag>:<ciphertext>" (base64 parts), AES-256-GCM, so tampering
 * or a wrong key is DETECTED (authenticated) instead of returning garbage.
 *
 * Covers: WhatsApp / Meta access tokens (User.fbAccessToken, Settings.metaAccessToken),
 * the Meta Ads token (User.metaAdsToken), and the secret fields inside the JSON config blobs
 * (Settings.paymentGateways gateway secrets, Settings.smtpConfig.pass, User.capiConfig.accessToken,
 * WaStore.paymentConfig gateway secrets) — via encryptedAttribute / encryptedJsonAttribute.
 *
 * Safe rollout (unchanged from the original token design):
 *  - Without TOKEN_ENCRYPTION_KEY nothing changes: values are stored and read as plain text.
 *  - With the key set, new and updated secrets are encrypted on save. Existing plain-text values
 *    keep working (read as-is) until services/encryptStoredTokens.js converts them on boot.
 *  - The key is separate from JWT_SECRET on purpose: rotating the JWT secret must never make
 *    every customer's stored secret unreadable. Never change or lose TOKEN_ENCRYPTION_KEY once
 *    secrets are encrypted with it (decrypt them first — see scripts/migrateSecrets.js --decrypt).
 *
 * Legacy read compatibility (#29): the retired AES-256-CBC scheme (utils/encryption.js, used for
 * metaAdsToken) is still READABLE here so a deploy can migrate it forward transparently. We never
 * WRITE that scheme from this module, and its insecure literal fallback key is gone — legacy blobs
 * are only ever decrypted with ENCRYPTION_KEY or JWT_SECRET.
 */
const crypto = require('crypto');

const PREFIX = 'enc:v1:';
let warnedNoKey = false;

// Legacy AES-256-CBC blob shape: "<32 hex iv>:<hex ciphertext>"
const LEGACY_CBC_RE = /^[0-9a-f]{32}:[0-9a-f]+$/i;

function getKey() {
    const raw = process.env.TOKEN_ENCRYPTION_KEY;
    if (!raw || String(raw).trim().length < 16) return null;
    return crypto.createHash('sha256').update(String(raw).trim()).digest(); // 32 bytes
}

/** True when the GCM key is configured (TOKEN_ENCRYPTION_KEY set to a usable value). */
function hasEncryptionKey() {
    return getKey() !== null;
}

function isEncryptedSecret(value) {
    return typeof value === 'string' && value.startsWith(PREFIX);
}

/** True when the value is a legacy AES-256-CBC blob ("<32 hex iv>:<hex ct>") rather than plain text. */
function isLegacyCbc(value) {
    return typeof value === 'string' && LEGACY_CBC_RE.test(value);
}

// ── Legacy AES-256-CBC reader (read-only, for migrating old metaAdsToken values) ──────────────
// Replicates utils/encryption.js key derivation EXACTLY so existing blobs decrypt, but drops the
// insecure literal fallback: only ENCRYPTION_KEY then JWT_SECRET are tried. Returns the plaintext
// on success, or null if no candidate key yields printable output.
function _deriveLegacyKey(keyString) {
    return crypto.createHash('sha256').update(String(keyString)).digest('base64').substring(0, 32);
}
function _looksPlausible(s) {
    // Meta/WhatsApp tokens are printable ASCII; reject garbage from a wrong CBC key.
    return typeof s === 'string' && s.length > 0 && /^[\x20-\x7E]+$/.test(s);
}
function legacyCbcDecrypt(value) {
    if (typeof value !== 'string' || !LEGACY_CBC_RE.test(value)) return null;
    const candidates = [process.env.ENCRYPTION_KEY, process.env.JWT_SECRET].filter(Boolean);
    for (const keyString of candidates) {
        try {
            const key = _deriveLegacyKey(keyString);
            const parts = value.split(':');
            const iv = Buffer.from(parts.shift(), 'hex');
            if (iv.length !== 16) continue;
            const ct = Buffer.from(parts.join(':'), 'hex');
            const decipher = crypto.createDecipheriv('aes-256-cbc', Buffer.from(key), iv);
            const out = Buffer.concat([decipher.update(ct), decipher.final()]).toString('utf8');
            if (_looksPlausible(out)) return out;
        } catch (_) { /* wrong key / bad padding — try the next candidate */ }
    }
    return null;
}

/** Encrypt a single secret for storage. Empty values, already-encrypted values and "no key" pass through. */
function encryptSecret(value) {
    if (value === null || value === undefined || value === '') return value;
    const text = String(value);
    if (isEncryptedSecret(text)) return text; // never double-encrypt
    const key = getKey();
    if (!key) {
        if (!warnedNoKey && process.env.NODE_ENV === 'production') {
            warnedNoKey = true;
            console.warn('[SECRETS] TOKEN_ENCRYPTION_KEY is not set: secrets are stored unencrypted.');
        }
        return text;
    }
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
    const ct = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    return `${PREFIX}${iv.toString('base64')}:${tag.toString('base64')}:${ct.toString('base64')}`;
}

/**
 * Decrypt a stored secret. Handles three cases so reads are transparent during/after migration:
 *   1. "enc:v1:..."  → the canonical AES-256-GCM scheme.
 *   2. legacy "<iv>:<ct>" hex → the retired AES-256-CBC scheme (read-only, for migration).
 *   3. anything else → plain text (legacy), returned as-is.
 * If a GCM value cannot be decrypted (missing/wrong key), the stored value is returned unchanged so
 * a later save never overwrites it, and the error is logged loudly.
 */
function decryptSecret(value) {
    if (isEncryptedSecret(value)) {
        const key = getKey();
        if (!key) {
            console.error('[SECRETS] Found an encrypted secret but TOKEN_ENCRYPTION_KEY is not set. Related features will fail until it is restored.');
            return value;
        }
        try {
            const [iv, tag, ct] = value.slice(PREFIX.length).split(':').map((p) => Buffer.from(p, 'base64'));
            const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
            decipher.setAuthTag(tag);
            return Buffer.concat([decipher.update(ct), decipher.final()]).toString('utf8');
        } catch (e) {
            console.error('[SECRETS] Could not decrypt a stored secret (wrong TOKEN_ENCRYPTION_KEY?):', e.message);
            return value;
        }
    }
    // Legacy AES-CBC blob (e.g. an un-migrated metaAdsToken): decrypt read-only.
    if (typeof value === 'string' && LEGACY_CBC_RE.test(value)) {
        const plain = legacyCbcDecrypt(value);
        if (plain !== null) return plain;
    }
    return value; // plain text
}

/** Sequelize attribute options that encrypt a single string column on save and decrypt on read. */
function encryptedAttribute(name) {
    return {
        get() { return decryptSecret(this.getDataValue(name)); },
        set(val) { this.setDataValue(name, encryptSecret(val)); },
    };
}

// ── Field-level encryption inside JSON config blobs (#29) ──────────────────────────────────────
// paymentGateways / smtpConfig / capiConfig / paymentConfig are JSON columns whose secret SUBFIELDS
// must be encrypted at rest while the surrounding structure stays plain (so the ~100 call sites that
// read e.g. settings.paymentGateways.razorpay.keyId keep working untouched). secretPaths are dot-paths
// to the secret string fields.

function _clone(obj) {
    if (obj === null || obj === undefined) return obj;
    try { return (typeof structuredClone === 'function') ? structuredClone(obj) : JSON.parse(JSON.stringify(obj)); }
    catch { return JSON.parse(JSON.stringify(obj)); }
}
function _getAtPath(obj, path) {
    const keys = path.split('.');
    let cur = obj;
    for (const k of keys) {
        if (cur === null || typeof cur !== 'object' || !(k in cur)) return undefined;
        cur = cur[k];
    }
    return cur;
}
function _setAtPath(obj, path, value) {
    const keys = path.split('.');
    let cur = obj;
    for (let i = 0; i < keys.length - 1; i++) {
        const k = keys[i];
        if (cur[k] === null || typeof cur[k] !== 'object') return false; // don't create structure that wasn't there
        cur = cur[k];
    }
    cur[keys[keys.length - 1]] = value;
    return true;
}

/** Transform a JSON blob by applying `fn` to each present secret-path string. Returns a new object. */
function _transformJsonSecrets(blob, secretPaths, fn) {
    if (blob === null || blob === undefined || typeof blob !== 'object') return blob;
    const out = _clone(blob);
    for (const path of secretPaths) {
        const v = _getAtPath(out, path);
        if (typeof v === 'string' && v !== '') _setAtPath(out, path, fn(v));
    }
    return out;
}

/** Encrypt the secret subfields of a JSON blob (idempotent: already-encrypted fields are left alone). */
function encryptJsonSecrets(blob, secretPaths) {
    return _transformJsonSecrets(blob, secretPaths, encryptSecret);
}
/** Decrypt the secret subfields of a JSON blob (handles GCM, legacy CBC and plain text). */
function decryptJsonSecrets(blob, secretPaths) {
    return _transformJsonSecrets(blob, secretPaths, decryptSecret);
}
/** True if any secret subfield is still stored as a non-encrypted (plain / legacy-CBC) string. */
function jsonHasUnencryptedSecret(blob, secretPaths) {
    if (blob === null || blob === undefined || typeof blob !== 'object') return false;
    for (const path of secretPaths) {
        const v = _getAtPath(blob, path);
        if (typeof v === 'string' && v !== '' && !isEncryptedSecret(v)) return true;
    }
    return false;
}

/** Sequelize attribute options that encrypt the named secret subfields of a JSON column. */
function encryptedJsonAttribute(name, secretPaths) {
    return {
        get() { return decryptJsonSecrets(this.getDataValue(name), secretPaths); },
        set(val) { this.setDataValue(name, encryptJsonSecrets(val, secretPaths)); },
    };
}

// Canonical map of every encrypted secret location, so the boot backfill and the migration script
// stay in lock-step with the models. Keep this in sync with the model definitions.
const SECRET_STRING_COLUMNS = [
    { model: 'Settings', column: 'metaAccessToken' },
    { model: 'User', column: 'fbAccessToken' },
    { model: 'User', column: 'metaAdsToken', legacyCbc: true },
];
const SECRET_JSON_COLUMNS = [
    { model: 'Settings', column: 'paymentGateways', paths: ['razorpay.keySecret', 'stripe.secretKey', 'phonepe.saltKey', 'cashfree.secretKey'] },
    { model: 'Settings', column: 'smtpConfig', paths: ['pass'] },
    { model: 'User', column: 'capiConfig', paths: ['accessToken'] },
    { model: 'WaStore', column: 'paymentConfig', paths: ['razorpayKeySecret', 'phonepeSaltKey'] },
];

module.exports = {
    PREFIX,
    hasEncryptionKey,
    isEncryptedSecret,
    isLegacyCbc,
    encryptSecret,
    decryptSecret,
    legacyCbcDecrypt,
    encryptedAttribute,
    encryptJsonSecrets,
    decryptJsonSecrets,
    jsonHasUnencryptedSecret,
    encryptedJsonAttribute,
    SECRET_STRING_COLUMNS,
    SECRET_JSON_COLUMNS,
};
