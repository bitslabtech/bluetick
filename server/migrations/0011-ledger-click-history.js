// Database plan, after Phase 5e: every button a customer presses on a campaign message is kept, not only the latest.
//
//   clicks  JSONB array of { b: button name, at: time } in the order pressed (NULL until the first press)
//
// A template with several quick-reply buttons ("which cities do you want to visit?") lets one customer answer
// more than once; "clickedButton" keeps the latest press and "clicks" keeps them all, so the broadcast page can
// list a person under every button they pressed. Presses made before this release were overwritten and cannot be
// recovered: the latest one of each message is copied into "clicks" below.
//
// The column is nullable without a default, so Postgres adds it without rewriting the table; the copy touches only
// the rows that have a pressed button. Undo: `down` drops the column ("clickedButton" is untouched).
module.exports = {
    async up({ context: { sequelize } }) {
        await sequelize.query(`ALTER TABLE "OutboundMessages" ADD COLUMN IF NOT EXISTS "clicks" JSONB`);
        await sequelize.query(
            `UPDATE "OutboundMessages"
                SET "clicks" = jsonb_build_array(jsonb_build_object('b', "clickedButton", 'at', COALESCE("clickedAt", "updatedAt")))
              WHERE "clickedButton" IS NOT NULL AND "clicks" IS NULL`);
    },
    async down({ context: { sequelize } }) {
        await sequelize.query(`ALTER TABLE "OutboundMessages" DROP COLUMN IF EXISTS "clicks"`);
    },
};
