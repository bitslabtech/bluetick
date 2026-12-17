// Check before foreign keys are added (database plan, Phase 5.4: the 57 reference columns that have none).
// READ-ONLY: it only runs SELECTs. Output is table, column and counts only: no names, ids or values.
//
// For each column: the table it should point to, whether the column can be empty, how many rows have a
// value, how many of those point to a row that does not exist (orphans), and the delete rule proposed in
// the plan. A foreign key cannot be added while orphans exist: each needs a decision (clear the value, or
// delete the row) first. Where the parent is not certain, both candidates are counted: the right one shows 0.
//
// How to run: Coolify -> the app (server) -> Terminal:
//   node scripts/db-reports/check-fk-orphans.js
//
// After migration 0019 (17 Dec 2026) the rule column shows the key that was added (CASCADE, SET NULL or
// BLOCK = NO ACTION) and "key" says whether it exists. OutboundMessages columns get no key (history): their
// orphans are expected and not counted.
//
// Rules: CASCADE = the row goes with its parent (pure child data). SET NULL = the row stays as history and
// the link is cleared (needs a column that can be empty). DECIDE = legal or billing record, or a self link:
// the rule needs an owner decision before the key is added.
require('dotenv').config();

const C = 'CASCADE';
const N = 'SET NULL';
const D = 'DECIDE';

// [table, column, [candidate parent tables], proposed rule]
const COLUMNS = [
    ['ApiUsageLogs', 'apiKeyId', ['ApiKeys'], N],
    ['ApiUsageLogs', 'userId', ['Users'], D],
    ['AutoTagRules', 'userId', ['Users'], C],
    ['Calls', 'conversationId', ['Conversations'], C],
    ['Calls', 'userId', ['Users'], C],
    ['Contacts', 'createdById', ['Users'], N],
    ['Contacts', 'userId', ['Users'], C],
    ['Conversations', 'userId', ['Users'], C],
    ['Coupons', 'techPartnerId', ['TechPartners', 'Users'], N],
    ['DeviceTokens', 'userId', ['Users'], C],
    ['Groups', 'userId', ['Users'], C],
    ['Invoices', 'transactionId', ['Transactions'], D],
    ['Invoices', 'userId', ['Users'], D],
    ['Labels', 'userId', ['Users'], C],
    ['MediaFiles', 'userId', ['Users'], C],
    ['MessageBillings', 'userId', ['Users'], D],
    ['Messages', 'createdById', ['Users'], N],
    ['Messages', 'userId', ['Users'], C],
    ['OutboundMessages', 'actorId', ['Users'], N],
    ['OutboundMessages', 'campaignId', ['Messages'], N],
    ['OutboundMessages', 'contactId', ['Contacts'], N],
    ['OutboundMessages', 'conversationId', ['Conversations'], N],
    ['OutboundMessages', 'ownerId', ['Users'], D],
    ['OutboundUsages', 'ownerId', ['Users'], D],
    ['QuickReplies', 'userId', ['Users'], C],
    ['RoadmapItems', 'suggesterId', ['Users'], N],
    ['Settings', 'userId', ['Users'], C],
    ['SystemNotifications', 'targetPlanId', ['Plans'], C],
    ['TechPartnerEarnings', 'referredUserId', ['Users'], D],
    ['TechPartnerEarnings', 'referrerId', ['Users', 'TechPartners'], D],
    ['TechPartnerPayouts', 'techPartnerId', ['TechPartners', 'Users'], D],
    ['TechPartnerPayouts', 'userId', ['Users'], D],
    ['Templates', 'createdById', ['Users'], N],
    ['Templates', 'userId', ['Users'], C],
    ['Tickets', 'userId', ['Users'], C],
    ['Transactions', 'planId', ['Plans'], N],
    ['Transactions', 'userId', ['Users'], D],
    ['Users', 'parentUserId', ['Users'], D],
    ['Users', 'planId', ['Plans'], N],
    ['Users', 'referredBy', ['Users'], N],
    ['Users', 'techPartnerId', ['TechPartners', 'Users'], N],
    ['VcardEnquiries', 'userId', ['Users'], C],
    ['VcardEnquiries', 'vcardId', ['Vcards'], C],
    ['VcardViewLogs', 'userId', ['Users'], C],
    ['WaCategories', 'parentId', ['WaCategories'], C],
    ['WaCategories', 'storeId', ['WaStores'], C],
    ['WaOrders', 'storeCustomerId', ['StoreCustomers'], N],
    ['WaProducts', 'categoryId', ['WaCategories'], N],
    ['WaQuotations', 'storeCustomerId', ['StoreCustomers'], N],
    ['WaUsageDailies', 'userId', ['Users'], D],
];

module.exports = { COLUMNS };

if (require.main === module) {
    (async () => {
        const { sequelize } = require('../../config/database');
        const q = (sql) => sequelize.query(sql, { type: sequelize.QueryTypes.SELECT });
        let withOrphans = 0;
        const { KEYS } = require('../../migrations/0019-foreign-keys');
        const decided = new Map(KEYS.map(([t, c, , r]) => [`${t}.${c}`, r === 'NO ACTION' ? 'BLOCK' : r]));
        const keys = new Set((await q(`SELECT conname FROM pg_constraint WHERE contype = 'f'`)).map((r) => r.conname));
        console.log('table.column                                 parent(s) -> orphans      empty?  rows  with value  rule       key');
        for (const [table, col, parents, proposed] of COLUMNS) {
            const rule = decided.get(`${table}.${col}`) || (table === 'OutboundMessages' ? 'NO KEY' : proposed);
            const hasKey = keys.has(`${table}_${col}_fkey`);
            const [meta] = await q(`SELECT is_nullable FROM information_schema.columns
                                     WHERE table_schema = 'public' AND table_name = '${table}' AND column_name = '${col}'`);
            if (!meta) { console.log(`${(table + '.' + col).padEnd(44)} COLUMN NOT FOUND`); continue; }
            const [counts] = await q(`SELECT COUNT(*)::int AS rows, COUNT("${col}")::int AS "withValue" FROM "${table}"`);
            const found = [];
            for (const parent of parents) {
                const [o] = await q(`SELECT COUNT(*)::int AS n FROM "${table}" t
                                      WHERE t."${col}" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "${parent}" p WHERE p."id" = t."${col}")`);
                found.push(`${parent}: ${o.n}`);
            }
            // a column with two candidate parents is fine when at least one shows 0
            const best = Math.min(...found.map((f) => Number(f.split(': ')[1])));
            if (best > 0 && rule !== 'NO KEY') withOrphans += 1;
            console.log(`${(table + '.' + col).padEnd(44)} ${found.join(', ').padEnd(30)} ${meta.is_nullable === 'YES' ? 'yes' : 'NO '}  ${String(counts.rows).padStart(6)} ${String(counts.withValue).padStart(10)}  ${rule.padEnd(9)}  ${hasKey ? 'yes' : (rule === 'NO KEY' ? '-' : 'MISSING')}`);
        }
        console.log('');
        console.log(`Columns with orphans (need a decision before the key is added): ${withOrphans}`);
        await sequelize.close();
    })().catch((err) => { console.error('Check failed:', err.message); process.exit(1); });
}
