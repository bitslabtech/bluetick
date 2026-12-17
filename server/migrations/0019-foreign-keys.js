// Database plan, Phase 5.4: foreign keys on the reference columns that had none.
//
// Decided 17 Dec 2026 from scripts/db-reports/check-fk-orphans.js (staging and production):
//   - Accounts are never removed from "Users" (account deletion marks the row 'deleted' and keeps it), so a key
//     to Users only stops mistakes. Money and usage records (invoices, payments, usage counts, billing, partner
//     earnings and payouts, API usage) and a team member's owner BLOCK a hard delete of their parent: a slip
//     cannot wipe tax records.
//   - Account data (contacts, chats, templates, media, settings, ...) goes WITH its user (CASCADE).
//   - Optional links (created-by, plan, partner, store customer, category, API key) are CLEARED when the parent
//     goes (SET NULL). A category's parent is cleared too, not cascaded: the store category sync deletes old
//     categories before it re-points their sub-categories. vCard enquiries are leads the app keeps after their
//     vCard is deleted ("Unknown vCard"), so "vcardId" may now be empty and is cleared.
//   - The outbound message log (OutboundMessages) gets no keys: it is history. A deleted contact keeps its id
//     there so a campaign retarget skips that person instead of sending to the bare phone number.
//   - Four columns could point to Users or TechPartners; the code says: Coupons.techPartnerId,
//     Users.techPartnerId, TechPartnerPayouts.techPartnerId -> TechPartners; TechPartnerEarnings.referrerId -> Users.
//
// Before a SET NULL key, links to rows that no longer exist are cleared (staging had one user on a deleted
// plan). Any other column with such links stops the migration with a clear error (production had none).
// Children of parents that are really deleted get an index, so the delete does not scan the child table.
// Undo: `down` drops the keys and indexes; vcardId stays nullable.
const C = 'CASCADE';
const N = 'SET NULL';
const B = 'NO ACTION'; // block

// [table, column, parent table, on delete]
const KEYS = [
    ['ApiUsageLogs', 'apiKeyId', 'ApiKeys', N],
    ['ApiUsageLogs', 'userId', 'Users', B],
    ['AutoTagRules', 'userId', 'Users', C],
    ['Calls', 'conversationId', 'Conversations', C],
    ['Calls', 'userId', 'Users', C],
    ['Contacts', 'createdById', 'Users', N],
    ['Contacts', 'userId', 'Users', C],
    ['Conversations', 'userId', 'Users', C],
    ['Coupons', 'techPartnerId', 'TechPartners', N],
    ['DeviceTokens', 'userId', 'Users', C],
    ['Groups', 'userId', 'Users', C],
    ['Invoices', 'transactionId', 'Transactions', B],
    ['Invoices', 'userId', 'Users', B],
    ['Labels', 'userId', 'Users', C],
    ['MediaFiles', 'userId', 'Users', C],
    ['MessageBillings', 'userId', 'Users', B],
    ['Messages', 'createdById', 'Users', N],
    ['Messages', 'userId', 'Users', C],
    ['OutboundUsages', 'ownerId', 'Users', B],
    ['QuickReplies', 'userId', 'Users', C],
    ['RoadmapItems', 'suggesterId', 'Users', N],
    ['Settings', 'userId', 'Users', C],
    ['SystemNotifications', 'targetPlanId', 'Plans', C],
    ['TechPartnerEarnings', 'referredUserId', 'Users', B],
    ['TechPartnerEarnings', 'referrerId', 'Users', B],
    ['TechPartnerPayouts', 'techPartnerId', 'TechPartners', B],
    ['TechPartnerPayouts', 'userId', 'Users', B],
    ['Templates', 'createdById', 'Users', N],
    ['Templates', 'userId', 'Users', C],
    ['Tickets', 'userId', 'Users', C],
    ['Transactions', 'planId', 'Plans', N],
    ['Transactions', 'userId', 'Users', B],
    ['Users', 'parentUserId', 'Users', B],
    ['Users', 'planId', 'Plans', N],
    ['Users', 'referredBy', 'Users', N],
    ['Users', 'techPartnerId', 'TechPartners', N],
    ['VcardEnquiries', 'userId', 'Users', C],
    ['VcardEnquiries', 'vcardId', 'Vcards', N],
    ['VcardViewLogs', 'userId', 'Users', C],
    ['WaCategories', 'parentId', 'WaCategories', N],
    ['WaCategories', 'storeId', 'WaStores', C],
    ['WaOrders', 'storeCustomerId', 'StoreCustomers', N],
    ['WaProducts', 'categoryId', 'WaCategories', N],
    ['WaQuotations', 'storeCustomerId', 'StoreCustomers', N],
    ['WaUsageDailies', 'userId', 'Users', B],
];

// Child columns whose parent rows are really deleted and that had no index ([table, column]).
const INDEXES = [
    ['Calls', 'conversationId'],
    ['Coupons', 'techPartnerId'],
    ['SystemNotifications', 'targetPlanId'],
    ['TechPartnerPayouts', 'techPartnerId'],
    ['Transactions', 'planId'],
    ['Users', 'planId'],
    ['Users', 'techPartnerId'],
    ['VcardEnquiries', 'vcardId'],
    ['WaProducts', 'categoryId'],
    ['WaQuotations', 'storeCustomerId'],
];

const keyName = (table, column) => `${table}_${column}_fkey`;
const indexName = (table, column) => `${table.toLowerCase()}_${column.replace(/[A-Z]/g, (m) => `_${m.toLowerCase()}`)}`;

module.exports = {
    KEYS,
    INDEXES,
    async up({ context: { sequelize } }) {
        await sequelize.transaction(async (transaction) => {
            const q = (sql) => sequelize.query(sql, { transaction });
            await q(`ALTER TABLE "VcardEnquiries" ALTER COLUMN "vcardId" DROP NOT NULL`);

            for (const [table, column, parent, rule] of KEYS) {
                const missing = `"${table}" t WHERE t."${column}" IS NOT NULL
                                  AND NOT EXISTS (SELECT 1 FROM "${parent}" p WHERE p."id" = t."${column}")`;
                if (rule === N) {
                    await q(`UPDATE "${table}" c SET "${column}" = NULL WHERE c."${column}" IS NOT NULL
                             AND NOT EXISTS (SELECT 1 FROM "${parent}" p WHERE p."id" = c."${column}")`);
                } else {
                    const [[{ n }]] = await q(`SELECT COUNT(*)::int AS n FROM ${missing}`);
                    if (n) throw new Error(`${table}.${column}: ${n} row(s) point to a missing ${parent} row; fix them before this migration (rule ${rule})`);
                }
                await q(`ALTER TABLE "${table}" DROP CONSTRAINT IF EXISTS "${keyName(table, column)}"`);
                await q(`ALTER TABLE "${table}" ADD CONSTRAINT "${keyName(table, column)}"
                         FOREIGN KEY ("${column}") REFERENCES "${parent}" ("id") ON DELETE ${rule} ON UPDATE CASCADE`);
            }
            for (const [table, column] of INDEXES) {
                await q(`CREATE INDEX IF NOT EXISTS "${indexName(table, column)}" ON "${table}" ("${column}")`);
            }
        });
    },
    async down({ context: { sequelize } }) {
        await sequelize.transaction(async (transaction) => {
            const q = (sql) => sequelize.query(sql, { transaction });
            for (const [table, column] of INDEXES) await q(`DROP INDEX IF EXISTS "${indexName(table, column)}"`);
            for (const [table, column] of KEYS) await q(`ALTER TABLE "${table}" DROP CONSTRAINT IF EXISTS "${keyName(table, column)}"`);
        });
    },
};
