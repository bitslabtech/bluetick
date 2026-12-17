// Database plan, Phase 5.2 release 1: a contact's and a conversation's labels as link rows, next to the JSON copies.
//
// Today each contact and conversation keeps its own JSON copy of its labels ({id, name, color}) in "labels". Renaming
// or deleting a label rewrites those copies (routes/labels.js rewriteLabels) and filtering by label is a text match on
// the JSON. The link tables hold only (owner row, label, position): name and colour live once, in "Labels".
//
// Release 1 changes no behaviour: nothing reads these tables yet.
//   1. Two tables, keys to both sides with ON DELETE CASCADE (deleting a label, contact or conversation drops its links).
//   2. Copy of every existing label copy that points to a real label of the same account. Copies that do not (an id
//      that is not a label, as the flow "fallback badge" {id: "<label name>"} writes, the old {label, color} shape, or
//      another account's label) are left out; scripts/db-reports/check-label-links.js counts them.
//   3. A trigger on "Contacts" and "Conversations" mirrors "labels" into the links on every insert and on every update
//      that sets "labels". It covers every writer, raw SQL included, without code edits. Release 3 replaces it with
//      code writing the links and drops the JSON columns.
//
//   position  the label's place in the JSON list (1 = first), so the order shown stays the same when reads switch.
//
// Undo: `down` drops the trigger, its function and both tables; the JSON columns are untouched by this migration.
const TABLES = [
    // [link table, owner table, owner key column]
    ['ContactLabels', 'Contacts', 'contactId'],
    ['ConversationLabels', 'Conversations', 'conversationId'],
];

// Valid label ids of one row's "labels" JSON with their first position. `src` is the owner row (NEW in the trigger,
// the table alias in the copy). The CASE keeps json_array_elements away from a value that is not an array, and the
// label must exist and belong to the same account.
const validLinks = (src) => `
    SELECT l."id" AS "labelId", MIN(e.ord)::int AS "position"
      FROM json_array_elements(CASE WHEN json_typeof(${src}."labels") = 'array' THEN ${src}."labels" ELSE '[]'::json END)
           WITH ORDINALITY AS e(v, ord)
      JOIN "Labels" l ON json_typeof(e.v) = 'object' AND l."id"::text = e.v->>'id' AND l."userId" = ${src}."userId"
     GROUP BY l."id"`;

module.exports = {
    TABLES,
    validLinks,
    async up({ context: { sequelize } }) {
        await sequelize.transaction(async (transaction) => {
            const q = (sql) => sequelize.query(sql, { transaction });
            for (const [link, owner, key] of TABLES) {
                await q(`
                    CREATE TABLE IF NOT EXISTS "${link}" (
                        "${key}" UUID NOT NULL REFERENCES "${owner}" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
                        "labelId" UUID NOT NULL REFERENCES "Labels" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
                        "position" INTEGER NOT NULL,
                        "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
                        PRIMARY KEY ("${key}", "labelId")
                    )`);
                // "who carries this label": label filter, label counts
                await q(`CREATE INDEX IF NOT EXISTS "${link.toLowerCase()}_label_id" ON "${link}" ("labelId")`);

                await q(`
                    INSERT INTO "${link}" ("${key}", "labelId", "position")
                    SELECT o."id", v."labelId", v."position"
                      FROM "${owner}" o CROSS JOIN LATERAL (${validLinks('o')}) v
                    ON CONFLICT DO NOTHING`);

                const fn = `mirror_${owner.toLowerCase()}_labels`;
                await q(`
                    CREATE OR REPLACE FUNCTION ${fn}() RETURNS trigger LANGUAGE plpgsql AS $$
                    BEGIN
                        DELETE FROM "${link}" k
                         WHERE k."${key}" = NEW."id"
                           AND k."labelId" NOT IN (SELECT v."labelId" FROM (${validLinks('NEW')}) v);
                        INSERT INTO "${link}" ("${key}", "labelId", "position")
                        SELECT NEW."id", v."labelId", v."position" FROM (${validLinks('NEW')}) v
                        ON CONFLICT ("${key}", "labelId") DO UPDATE SET "position" = EXCLUDED."position";
                        RETURN NULL;
                    END $$`);
                await q(`DROP TRIGGER IF EXISTS ${fn}_insert ON "${owner}"`);
                await q(`DROP TRIGGER IF EXISTS ${fn}_update ON "${owner}"`);
                // insert: only when there is something to copy; update: only when "labels" is set and really changed
                await q(`
                    CREATE TRIGGER ${fn}_insert AFTER INSERT ON "${owner}" FOR EACH ROW
                    WHEN (NEW."labels" IS NOT NULL) EXECUTE FUNCTION ${fn}()`);
                await q(`
                    CREATE TRIGGER ${fn}_update AFTER UPDATE OF "labels" ON "${owner}" FOR EACH ROW
                    WHEN (NEW."labels"::text IS DISTINCT FROM OLD."labels"::text) EXECUTE FUNCTION ${fn}()`);
            }
        });
    },
    async down({ context: { sequelize } }) {
        await sequelize.transaction(async (transaction) => {
            for (const [link, owner] of TABLES) {
                const fn = `mirror_${owner.toLowerCase()}_labels`;
                await sequelize.query(`DROP TRIGGER IF EXISTS ${fn}_insert ON "${owner}"`, { transaction });
                await sequelize.query(`DROP TRIGGER IF EXISTS ${fn}_update ON "${owner}"`, { transaction });
                await sequelize.query(`DROP FUNCTION IF EXISTS ${fn}()`, { transaction });
                await sequelize.query(`DROP TABLE IF EXISTS "${link}"`, { transaction });
            }
        });
    },
};
