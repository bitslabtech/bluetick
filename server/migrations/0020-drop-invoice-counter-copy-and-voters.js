// Database plan, 5g release 2: remove the old copies release 1 (migration 0018) kept for an undo.
//
//   - SystemConfigs.settings.invoiceConfig.currentInvoiceSequence: the next invoice number now lives only in
//     InvoiceCounters. The admin page still shows it (routes/system.js fills it in from the table).
//   - RoadmapItems.voters (JSON list of user ids): votes live only in RoadmapVotes; upvotes stays (the count).
//
// Nothing else in the settings changes; invoices, payments and plans are not touched.
// After this, never redeploy a master older than b25db0d (5g release 1): that code reads the removed copies,
// would restart the invoice numbers from the starting number and hit numbers already used.
// Undo: `down` adds the column back filled from RoadmapVotes and writes the counter back into the settings.
module.exports = {
    async up({ context: { sequelize } }) {
        await sequelize.transaction(async (transaction) => {
            const q = (sql) => sequelize.query(sql, { transaction });
            await q(`UPDATE "SystemConfigs"
                        SET "settings" = ("settings"::jsonb #- '{invoiceConfig,currentInvoiceSequence}')::json
                      WHERE json_typeof("settings"->'invoiceConfig') = 'object'
                        AND ("settings"->'invoiceConfig') ->> 'currentInvoiceSequence' IS NOT NULL`);
            await q(`ALTER TABLE "RoadmapItems" DROP COLUMN IF EXISTS "voters"`);
        });
    },
    async down({ context: { sequelize } }) {
        await sequelize.transaction(async (transaction) => {
            const q = (sql) => sequelize.query(sql, { transaction });
            await q(`ALTER TABLE "RoadmapItems" ADD COLUMN IF NOT EXISTS "voters" JSON DEFAULT '[]'::json`);
            await q(`UPDATE "RoadmapItems" r
                        SET "voters" = COALESCE((SELECT json_agg(v."userId" ORDER BY v."createdAt") FROM "RoadmapVotes" v WHERE v."itemId" = r."id"), '[]'::json)`);
            await q(`UPDATE "SystemConfigs" s
                        SET "settings" = jsonb_set(s."settings"::jsonb, '{invoiceConfig,currentInvoiceSequence}', to_jsonb(c."nextValue"))::json
                       FROM "InvoiceCounters" c
                      WHERE c."name" = 'invoice' AND json_typeof(s."settings"->'invoiceConfig') = 'object'`);
        });
    },
};
