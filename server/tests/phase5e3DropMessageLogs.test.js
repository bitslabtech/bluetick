/**
 * Database plan, Phase 5e.3 part 2: the MessageLogs table is dropped by migration 0014, so no app code may
 * load the model or name the table (old migrations and the baseline still build it, then 0014 removes it).
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const SKIP_DIRS = new Set(['node_modules', 'tests', 'migrations', 'coverage', 'results']);

function jsFiles(dir) {
    return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
        const p = path.join(dir, e.name);
        if (e.isDirectory()) return SKIP_DIRS.has(e.name) ? [] : jsFiles(p);
        return e.name.endsWith('.js') ? [p] : [];
    });
}

test('the model file is gone and no app code requires it or queries the table', () => {
    expect(fs.existsSync(path.join(ROOT, 'models', 'MessageLog.js'))).toBe(false);
    const offenders = [];
    for (const f of jsFiles(ROOT)) {
        const src = fs.readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
        if (/models\/MessageLog['"]|\bMessageLog\.(create|find|update|destroy|count|bulkCreate)|"MessageLogs"/.test(src)) offenders.push(path.relative(ROOT, f));
    }
    expect(offenders).toEqual([]);
});

test('migration 0014 drops the table (IF EXISTS) and its down() builds it again, empty', async () => {
    const m = require('../migrations/0014-drop-message-logs');
    const sql = [];
    const sequelize = { query: async (q) => { sql.push(q.replace(/\s+/g, ' ').trim()); }, transaction: async (fn) => fn({}) };
    await m.up({ context: { sequelize } });
    expect(sql).toEqual(['DROP TABLE IF EXISTS "MessageLogs"']);
    sql.length = 0;
    await m.down({ context: { sequelize } });
    expect(sql.some((q) => q.startsWith('CREATE TABLE IF NOT EXISTS "MessageLogs"') && q.includes('REFERENCES "Messages"(id) ON UPDATE CASCADE ON DELETE CASCADE'))).toBe(true);
    expect(sql.some((q) => q.includes('message_logs_campaign_id_updated_at'))).toBe(true);
});

test('the schema snapshot no longer lists the table', () => {
    const snap = fs.readFileSync(path.join(ROOT, 'migrations', 'expected-schema.txt'), 'utf8');
    expect(snap).not.toMatch(/MessageLogs/);
});
