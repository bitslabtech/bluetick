#!/usr/bin/env node
/**
 * Secret-at-rest migration & visibility tool (#29).
 *
 * The server already encrypts un-migrated secrets on boot (services/encryptStoredTokens.js) once
 * TOKEN_ENCRYPTION_KEY is set. This script is for:
 *   --report   (default) read-only: count encrypted vs. plain/legacy secrets per column. No writes.
 *   --encrypt  run the same forward migration the server runs on boot, now, and report counts.
 *   --decrypt  DANGER: write every secret back as PLAIN TEXT (for key rotation / off-boarding).
 *              Requires --yes. Use before changing/removing TOKEN_ENCRYPTION_KEY, then re-encrypt.
 *
 * Usage:
 *   node server/scripts/migrateSecrets.js --report
 *   node server/scripts/migrateSecrets.js --encrypt
 *   node server/scripts/migrateSecrets.js --decrypt --yes
 *
 * Never prints secret values. Run it on a host that has the same env (TOKEN_ENCRYPTION_KEY,
 * and ENCRYPTION_KEY/JWT_SECRET for reading any legacy metaAdsToken) as the app.
 */
require('dotenv').config();
const { sequelize } = require('../config/database');
const box = require('../utils/secretBox');
const { encryptStoredTokens } = require('../services/encryptStoredTokens');

const Settings = require('../models/Settings');
const User = require('../models/User');
const WaStore = require('../models/WaStore');
const MODELS = { Settings, User, WaStore };

const args = process.argv.slice(2);
const mode = args.includes('--decrypt') ? 'decrypt' : args.includes('--encrypt') ? 'encrypt' : 'report';
const confirmed = args.includes('--yes');

function classify(value) {
    if (value === null || value === undefined || value === '') return 'empty';
    if (box.isEncryptedSecret(value)) return 'encrypted';
    if (box.isLegacyCbc(value)) return 'legacy-cbc';
    return 'plain';
}

// Every secret location: string columns + JSON sub-paths.
const STRING_TARGETS = box.SECRET_STRING_COLUMNS;         // [{ model, column }]
const JSON_TARGETS = box.SECRET_JSON_COLUMNS;             // [{ model, column, paths }]

function getAtPath(obj, path) {
    return path.split('.').reduce((cur, k) => (cur && typeof cur === 'object' ? cur[k] : undefined), obj);
}

async function report() {
    const tally = {};
    const bump = (label, cls) => { tally[label] = tally[label] || { empty: 0, plain: 0, 'legacy-cbc': 0, encrypted: 0 }; tally[label][cls] += 1; };

    for (const { model, column } of STRING_TARGETS) {
        const rows = await MODELS[model].findAll({ attributes: ['id', column] });
        for (const r of rows) bump(`${model}.${column}`, classify(r.getDataValue(column)));
    }
    for (const { model, column, paths } of JSON_TARGETS) {
        const rows = await MODELS[model].findAll({ attributes: ['id', column] });
        for (const r of rows) {
            const blob = r.getDataValue(column);
            for (const p of paths) bump(`${model}.${column}.${p}`, classify(getAtPath(blob, p)));
        }
    }

    console.log(`\nTOKEN_ENCRYPTION_KEY: ${box.hasEncryptionKey() ? 'SET (encryption active)' : 'NOT SET (secrets stored as plain text)'}`);
    console.log('\nSecret                                            plain  legacy  encrypted');
    console.log('------------------------------------------------- -----  ------  ---------');
    let needsWork = 0;
    for (const [label, c] of Object.entries(tally)) {
        needsWork += c.plain + c['legacy-cbc'];
        console.log(`${label.padEnd(49)} ${String(c.plain).padStart(5)}  ${String(c['legacy-cbc']).padStart(6)}  ${String(c.encrypted).padStart(9)}`);
    }
    console.log(`\n${needsWork} secret value(s) are not yet on the AES-256-GCM scheme.`);
    if (needsWork && !box.hasEncryptionKey()) console.log('Set TOKEN_ENCRYPTION_KEY first, then run --encrypt (or just redeploy).');
    else if (needsWork) console.log('Run with --encrypt (or redeploy) to migrate them.');
}

async function encrypt() {
    if (!box.hasEncryptionKey()) { console.error('TOKEN_ENCRYPTION_KEY is not set — nothing to do.'); return; }
    const res = await encryptStoredTokens({ sequelize, models: MODELS });
    console.log(`Done. Encrypted ${res.encrypted || 0} secret(s)${res.failed ? `, ${res.failed} failed` : ''}.`);
}

async function decrypt() {
    if (!confirmed) { console.error('Refusing to write plain-text secrets without --yes. Re-run: --decrypt --yes'); process.exitCode = 1; return; }
    let changed = 0;
    for (const { model, column } of STRING_TARGETS) {
        const rows = await MODELS[model].findAll({ attributes: ['id', column] });
        for (const r of rows) {
            const raw = r.getDataValue(column);
            if (!box.isEncryptedSecret(raw) && !box.isLegacyCbc(raw)) continue;
            const plain = box.decryptSecret(raw);
            if (plain === raw) continue; // couldn't decrypt — leave it
            r.setDataValue(column, plain);
            await r.save({ fields: [column] });
            changed += 1;
        }
    }
    for (const { model, column, paths } of JSON_TARGETS) {
        const rows = await MODELS[model].findAll({ attributes: ['id', column] });
        for (const r of rows) {
            const raw = r.getDataValue(column);
            if (!raw || typeof raw !== 'object') continue;
            const hasEnc = paths.some((p) => { const v = getAtPath(raw, p); return box.isEncryptedSecret(v) || box.isLegacyCbc(v); });
            if (!hasEnc) continue;
            r.setDataValue(column, box.decryptJsonSecrets(raw, paths));
            r.changed(column, true);
            await r.save({ fields: [column] });
            changed += 1;
        }
    }
    console.log(`Decrypted ${changed} row(s) back to plain text. Rotate/remove TOKEN_ENCRYPTION_KEY now, then re-encrypt.`);
}

(async () => {
    try {
        await sequelize.authenticate();
        if (mode === 'report') await report();
        else if (mode === 'encrypt') await encrypt();
        else await decrypt();
    } catch (e) {
        console.error('migrateSecrets failed:', e.message);
        process.exitCode = 1;
    } finally {
        await sequelize.close();
    }
})();
