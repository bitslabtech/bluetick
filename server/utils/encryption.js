const crypto = require('crypto');
require('dotenv').config();

/**
 * LEGACY AES-256-CBC scheme (unauthenticated). Superseded by the AES-256-GCM scheme in
 * utils/secretBox.js (#29). Kept ONLY so metaAdsToken can still be WRITTEN this way while
 * TOKEN_ENCRYPTION_KEY is not yet configured (no downgrade to plain text), and read back.
 * The insecure literal fallback key ('default-insecure-fallback-key-32!') has been removed:
 * a real ENCRYPTION_KEY or JWT_SECRET is now required, otherwise values pass through as plain
 * text (and a warning is logged) rather than being "encrypted" under a publicly-known key.
 */
const algorithm = 'aes-256-cbc';
// Derive a 32-byte key from ENCRYPTION_KEY or JWT_SECRET (no insecure built-in fallback).
const keyString = process.env.ENCRYPTION_KEY || process.env.JWT_SECRET || null;
const key = keyString
    ? crypto.createHash('sha256').update(String(keyString)).digest('base64').substring(0, 32)
    : null;
let warnedNoLegacyKey = false;

function encrypt(text) {
    if (!text) return text;
    if (!key) {
        if (!warnedNoLegacyKey) {
            warnedNoLegacyKey = true;
            console.warn('[ENCRYPTION] Neither ENCRYPTION_KEY nor JWT_SECRET is set — value stored as plain text. Set TOKEN_ENCRYPTION_KEY to enable encryption at rest.');
        }
        return text;
    }
    try {
        const iv = crypto.randomBytes(16);
        const cipher = crypto.createCipheriv(algorithm, Buffer.from(key), iv);
        let encrypted = cipher.update(text);
        encrypted = Buffer.concat([encrypted, cipher.final()]);
        return iv.toString('hex') + ':' + encrypted.toString('hex');
    } catch (error) {
        console.error('[ENCRYPTION] Encrypt error:', error.message);
        return text;
    }
}

function decrypt(text) {
    if (!text) return text;
    if (!text.includes(':')) return text; // Probably already plain text (migration safe)
    if (!key) return text; // no key configured — cannot be our ciphertext; treat as plain text

    try {
        const textParts = text.split(':');
        const iv = Buffer.from(textParts.shift(), 'hex');
        const encryptedText = Buffer.from(textParts.join(':'), 'hex');
        
        // If IV is invalid length, it might be a weird plain text string
        if (iv.length !== 16) return text;

        const decipher = crypto.createDecipheriv(algorithm, Buffer.from(key), iv);
        let decrypted = decipher.update(encryptedText);
        decrypted = Buffer.concat([decrypted, decipher.final()]);
        return decrypted.toString();
    } catch (error) {
        console.error('[ENCRYPTION] Decrypt error:', error.message);
        // Fallback to plain text in case it wasn't encrypted but happened to contain a colon
        return text;
    }
}

module.exports = { encrypt, decrypt };
