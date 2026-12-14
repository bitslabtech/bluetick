// Phase 5a.1 (DB_OPTIMIZATION_PLAN.md, "Phase 5 batch plan"): one WhatsApp account row per owner.
//
// Today the number and token are stored twice: manual keys in Settings (these win) and the Facebook
// sign-up fields on Users (the fallback), and services/outbound/credentials.js picks between them.
// This adds the table they move to. Release 1 only keeps it as a copy: services/whatsappAccounts.js
// fills it at start-up and after every save of those fields; nothing reads it yet.
//
//   ownerId        one row per owner; deleted with the user (ON DELETE CASCADE)
//   phoneNumberId  one owner per number (unique), as utils/numberOwner.js already assumes
//
// Empty table, so it is created in one step. Undo: `down` drops it (the old columns are untouched).
module.exports = {
    async up({ context: { sequelize } }) {
        await sequelize.query(`
            CREATE TABLE IF NOT EXISTS "WhatsappAccounts" (
                "id" UUID NOT NULL PRIMARY KEY,
                "ownerId" UUID NOT NULL REFERENCES "Users" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
                "source" VARCHAR(16) NOT NULL,
                "phoneNumberId" VARCHAR(500) NOT NULL,
                "wabaId" VARCHAR(500),
                "accessToken" TEXT NOT NULL,
                "webhookVerifyToken" VARCHAR(255),
                "displayPhoneNumber" VARCHAR(255),
                "phoneDigits" VARCHAR(32),
                "verifiedName" VARCHAR(255),
                "nameStatus" VARCHAR(255),
                "qualityRating" VARCHAR(255),
                "tier" VARCHAR(255),
                "accountAlert" JSON,
                "conversations24h" INTEGER,
                "conversationsFetchedAt" TIMESTAMP WITH TIME ZONE,
                "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL,
                "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL
            )`);
        await sequelize.query(`CREATE UNIQUE INDEX IF NOT EXISTS "whatsapp_accounts_owner_id_unique" ON "WhatsappAccounts" ("ownerId")`);
        await sequelize.query(`CREATE UNIQUE INDEX IF NOT EXISTS "whatsapp_accounts_phone_number_id_unique" ON "WhatsappAccounts" ("phoneNumberId")`);
        await sequelize.query(`CREATE INDEX IF NOT EXISTS "whatsapp_accounts_phone_digits" ON "WhatsappAccounts" ("phoneDigits")`);
    },
    async down({ context: { sequelize } }) {
        await sequelize.query(`DROP TABLE IF EXISTS "WhatsappAccounts"`);
    },
};
