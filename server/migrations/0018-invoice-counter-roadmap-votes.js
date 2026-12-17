// Database plan, 5g release 1: the invoice counter and roadmap votes leave the JSON they were kept in.
//
// InvoiceCounters: one row, name 'invoice', nextValue = the {SEQ} the next invoice gets. It was
// SystemConfigs.settings.invoiceConfig.currentInvoiceSequence, which every admin settings save wrote back with
// the value from when the page loaded, so a payment in between got its number reused (unique key error, no
// invoice). utils/invoiceNumber.js now takes the number from this table; the JSON copy is kept in step until
// release 2.
//
// RoadmapVotes: one row per user per roadmap item. It was RoadmapItems.voters (a JSON array saved without a
// lock, so two votes at once lost one). The vote route now writes this table; voters and upvotes are kept in
// step from it until release 2.
//
// Copies: the counter from currentInvoiceSequence, else invoiceStartNumber, else 1 (whole numbers above 0 only);
// votes from voters (only ids of existing users, each once), and each item's upvotes set to its vote count.
// Undo: `down` drops both tables (the JSON copies are current).
module.exports = {
    async up({ context: { sequelize } }) {
        await sequelize.transaction(async (transaction) => {
            const q = (sql) => sequelize.query(sql, { transaction });

            await q(`
                CREATE TABLE IF NOT EXISTS "InvoiceCounters" (
                    "name" VARCHAR(32) PRIMARY KEY,
                    "nextValue" INTEGER NOT NULL CHECK ("nextValue" > 0),
                    "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
                )`);
            await q(`
                INSERT INTO "InvoiceCounters" ("name", "nextValue", "updatedAt")
                SELECT 'invoice', COALESCE(
                           CASE WHEN ic->>'currentInvoiceSequence' ~ '^[0-9]{1,9}$' AND (ic->>'currentInvoiceSequence')::int > 0
                                THEN (ic->>'currentInvoiceSequence')::int END,
                           CASE WHEN ic->>'invoiceStartNumber' ~ '^[0-9]{1,9}$' AND (ic->>'invoiceStartNumber')::int > 0
                                THEN (ic->>'invoiceStartNumber')::int END,
                           1), NOW()
                  FROM (SELECT (SELECT CASE WHEN json_typeof(s."settings"->'invoiceConfig') = 'object'
                                            THEN s."settings"->'invoiceConfig' END
                                  FROM "SystemConfigs" s WHERE s."id" = 1) AS ic) x
                ON CONFLICT ("name") DO NOTHING`);

            await q(`
                CREATE TABLE IF NOT EXISTS "RoadmapVotes" (
                    "itemId" UUID NOT NULL REFERENCES "RoadmapItems" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
                    "userId" UUID NOT NULL REFERENCES "Users" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
                    "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
                    PRIMARY KEY ("itemId", "userId")
                )`);
            await q(`CREATE INDEX IF NOT EXISTS "roadmap_votes_user_id" ON "RoadmapVotes" ("userId")`);
            await q(`
                INSERT INTO "RoadmapVotes" ("itemId", "userId", "createdAt")
                SELECT DISTINCT r."id", u."id", NOW()
                  FROM "RoadmapItems" r
                 CROSS JOIN LATERAL json_array_elements_text(
                       CASE WHEN json_typeof(r."voters") = 'array' THEN r."voters" ELSE '[]'::json END) AS v(txt)
                  JOIN "Users" u ON u."id"::text = v.txt
                ON CONFLICT DO NOTHING`);
            await q(`
                UPDATE "RoadmapItems" r
                   SET "upvotes" = c.n
                  FROM (SELECT r2."id", (SELECT COUNT(*)::int FROM "RoadmapVotes" v WHERE v."itemId" = r2."id") AS n
                          FROM "RoadmapItems" r2) c
                 WHERE c."id" = r."id" AND r."upvotes" IS DISTINCT FROM c.n`);
        });
    },
    async down({ context: { sequelize } }) {
        await sequelize.query(`DROP TABLE IF EXISTS "RoadmapVotes"`);
        await sequelize.query(`DROP TABLE IF EXISTS "InvoiceCounters"`);
    },
};
