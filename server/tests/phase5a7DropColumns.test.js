/**
 * Database plan, Phase 5a last step: the old WhatsApp columns on Users and Settings are gone (migration 0015),
 * so no model lists them and no app code reads them from a User or Settings row.
 */
const fs = require('fs');
const path = require('path');
const m = require('../migrations/0015-drop-old-whatsapp-columns');

test('migration 0015 drops the 11 User and 3 Settings columns in one transaction, and down() adds them back', async () => {
    const sql = [];
    const sequelize = { query: async (q) => { sql.push(q); }, transaction: async (fn) => fn({}) };
    await m.up({ context: { sequelize } }, { log() {} });
    expect(sql).toHaveLength(2);
    expect(sql[0]).toMatch(/^ALTER TABLE "Users" DROP COLUMN IF EXISTS "fbAccessToken"/);
    expect((sql[0].match(/DROP COLUMN/g) || []).length).toBe(11);
    expect((sql[1].match(/DROP COLUMN/g) || []).length).toBe(3);
    expect(sql.join(' ')).not.toMatch(/metaBusinessId|webhookVerifyToken/); // kept on purpose
    sql.length = 0;
    await m.down({ context: { sequelize } });
    expect(sql.filter((q) => /ADD COLUMN/.test(q))).toHaveLength(2);
    expect(sql.filter((q) => /CREATE INDEX/.test(q))).toHaveLength(2);
});

test('the models no longer list the columns; the two kept ones stay', () => {
    const user = fs.readFileSync(path.join(__dirname, '..', 'models', 'User.js'), 'utf8');
    const settings = fs.readFileSync(path.join(__dirname, '..', 'models', 'Settings.js'), 'utf8');
    for (const [c] of m.USER_COLUMNS) expect(user).not.toMatch(new RegExp(`\\n    ${c}: \\{`));
    for (const [c] of m.SETTINGS_COLUMNS) expect(settings).not.toMatch(new RegExp(`\\n    ${c}: \\{`));
    expect(user).toMatch(/\n    metaBusinessId: \{/);
    expect(settings).toMatch(/\n    webhookVerifyToken: \{/);
});

test('the schema snapshot has none of the dropped columns', () => {
    const snap = fs.readFileSync(path.join(__dirname, '..', 'migrations', 'expected-schema.txt'), 'utf8');
    for (const [c] of m.USER_COLUMNS) expect(snap).not.toMatch(new RegExp(`^column Users\\.${c} `, 'm'));
    for (const [c] of m.SETTINGS_COLUMNS) expect(snap).not.toMatch(new RegExp(`^column Settings\\.${c} `, 'm'));
    expect(snap).toMatch(/^column Users\.metaBusinessId /m);
    expect(snap).toMatch(/^column Settings\.webhookVerifyToken /m);
});
