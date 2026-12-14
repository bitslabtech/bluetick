// Check of the WhatsappAccounts copy (database plan, Phase 5a). READ-ONLY: it only runs SELECTs.
//
// Compares every owner's WhatsappAccounts row with what their User and Settings rows say today
// (services/whatsappAccounts.js, the same rule the senders use), and lists the cases that need a
// decision before readers move to the new table. Output is owner ids, field names and counts only:
// no numbers, names or tokens.
//
// How to run: Coolify -> the app (server) -> Terminal:
//   node scripts/db-reports/check-whatsapp-accounts.js
// "Differences: 0" means the copy matches.
require('dotenv').config();

(async () => {
    const { sequelize } = require('../../config/database');
    const User = require('../../models/User');
    const Settings = require('../../models/Settings');
    const WhatsappAccount = require('../../models/WhatsappAccount');
    const { accountFromSources, differences, USER_FIELDS, SETTINGS_FIELDS } = require('../../services/whatsappAccounts');
    const clean = (v) => String(v || '').replace(/[^\x20-\x7E]/g, '').trim();

    const [users, settings, rows] = await Promise.all([
        User.findAll({ attributes: ['id', ...USER_FIELDS] }),
        Settings.findAll({ attributes: ['id', 'userId', ...SETTINGS_FIELDS] }),
        WhatsappAccount.findAll(),
    ]);
    const settingsOf = new Map(settings.filter((s) => s.userId).map((s) => [s.userId, s]));
    const rowOf = new Map(rows.map((r) => [r.ownerId, r]));
    const userIds = new Set(users.map((u) => u.id));

    const problems = [];
    let expected = 0;
    for (const u of users) {
        const want = accountFromSources(u, settingsOf.get(u.id));
        const row = rowOf.get(u.id);
        if (want) expected++;
        if (!want && row) problems.push([u.id, 'has a row but no number in either place']);
        else if (want && !row) problems.push([u.id, 'missing row']);
        else if (want && row) {
            const diff = Object.keys(differences(row, want));
            if (diff.length) problems.push([u.id, `differs: ${diff.join(', ')}`]);
        }
    }
    for (const r of rows) if (!userIds.has(r.ownerId)) problems.push([r.ownerId, 'row for a user that no longer exists']);

    // Decisions needed before 5a.2: the two places name different numbers, or one number has two owners
    const twoNumbers = [];
    const ownersOfNumber = new Map();
    const add = (num, owner) => { if (!num) return; if (!ownersOfNumber.has(num)) ownersOfNumber.set(num, new Set()); ownersOfNumber.get(num).add(owner); };
    for (const u of users) {
        const s = settingsOf.get(u.id);
        const a = clean(u.metaPhoneNumberId), b = clean(s && s.metaPhoneNumberId);
        if (a && b && a !== b) twoNumbers.push(u.id);
        const wa = clean(u.wabaId), wb = clean(s && s.metaBusinessAccountId);
        if (a && b && a === b && wa && wb && wa !== wb) twoNumbers.push(`${u.id} (same number, different WABA)`);
        add(a, u.id); add(b, u.id);
    }
    const shared = [...ownersOfNumber.values()].filter((o) => o.size > 1).map((o) => [...o].join(' + '));

    console.log('');
    console.log(`Owners with a WhatsApp number: ${expected}`);
    console.log(`WhatsappAccounts rows:         ${rows.length}`);
    console.log(`  from manual keys (Settings): ${rows.filter((r) => r.source === 'settings').length}`);
    console.log(`  from Facebook sign-up (Users): ${rows.filter((r) => r.source === 'user').length}`);
    console.log(`Differences: ${problems.length}`);
    for (const [id, what] of problems) console.log(`  owner ${id}: ${what}`);
    console.log(`Owners whose Settings and Users name different numbers (or WABAs): ${twoNumbers.length}`);
    for (const id of twoNumbers) console.log(`  owner ${id}`);
    console.log(`Numbers used by more than one owner: ${shared.length}`);
    for (const owners of shared) console.log(`  owners ${owners}`);
    console.log('');
    await sequelize.close();
})().catch((err) => { console.error('Check failed:', err.message); process.exit(1); });
