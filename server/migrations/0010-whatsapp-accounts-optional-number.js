// Phase 5a.3 step 1 (DB_OPTIMIZATION_PLAN.md): a WhatsApp account row may exist before its number does.
//
// A Facebook sign-up can stop half way with a token and a WhatsApp Business Account id but no number
// (routes/whatsappAuth.js saves them first), and the old columns hold that state. For the table to hold it
// too, "phoneNumberId" can be empty. The unique index on it stays: Postgres lets many rows be empty.
// Nothing sends from a row without a number (services/outbound/credentials.js treats it as not connected).
//
// Undo: `down` puts NOT NULL back, which fails while a row without a number exists (those rows are
// removed first, as the 5a.1 rules would never have created them).
module.exports = {
    async up({ context: { sequelize } }) {
        await sequelize.query(`ALTER TABLE "WhatsappAccounts" ALTER COLUMN "phoneNumberId" DROP NOT NULL`);
    },
    async down({ context: { sequelize } }) {
        await sequelize.query(`DELETE FROM "WhatsappAccounts" WHERE "phoneNumberId" IS NULL`);
        await sequelize.query(`ALTER TABLE "WhatsappAccounts" ALTER COLUMN "phoneNumberId" SET NOT NULL`);
    },
};
