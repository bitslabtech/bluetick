// Schema patches that ran at start-up before sequelize.sync() before versioned migrations existed.
// Each one is idempotent. They still run in DB_SCHEMA_MODE=sync (the default) so existing databases
// keep getting them; migration 0001 contains the same changes, so in DB_SCHEMA_MODE=migrations
// this file is not used.
async function runLegacySchemaPatches(sequelize) {
    // Ensure SYSTEM_ALERT is added to the enum for Postgres databases
    // since sequelize.sync({ alter: true }) often fails to update ENUMs dynamically
    try {
        await sequelize.query(`ALTER TYPE "enum_AdminNotifications_type" ADD VALUE IF NOT EXISTS 'SYSTEM_ALERT';`);
        console.log('Added SYSTEM_ALERT to AdminNotifications type enum.');
    } catch (e) {
        // Postgres < 12 doesn't support IF NOT EXISTS, or the type might be named differently
        // Ignore error if it already exists or if it's not a postgres dialect
        if (e.message && !e.message.includes('already exists') && !e.message.includes('syntax error')) {
            // For older postgres versions without IF NOT EXISTS:
            try {
                await sequelize.query(`ALTER TYPE "enum_AdminNotifications_type" ADD VALUE 'SYSTEM_ALERT';`);
                console.log('Added SYSTEM_ALERT to AdminNotifications type enum (legacy fallback).');
            } catch (err) { }
        }
    }

    // ── WaStore custom domain status migration ──────────────────────────────
    // MUST run BEFORE sequelize.sync() so that sync sees the columns already
    // exist and does NOT try to generate its own broken ENUM ALTER SQL.
    // Each statement has its own try-catch so errors (column/type already exists)
    // are silently ignored.
    try { await sequelize.query(`CREATE TYPE "enum_WaStores_domainStatus" AS ENUM('pending', 'verified', 'failed');`); } catch (e) { /* already exists — ignore */ }
    try { await sequelize.query(`ALTER TABLE "WaStores" ADD COLUMN "domainStatus" "enum_WaStores_domainStatus" DEFAULT NULL;`); } catch (e) { /* already exists — ignore */ }
    try { await sequelize.query(`ALTER TABLE "WaStores" ADD COLUMN "domainVerifiedAt" TIMESTAMP WITH TIME ZONE DEFAULT NULL;`); } catch (e) { /* already exists — ignore */ }
    try { await sequelize.query(`ALTER TABLE "WaStores" ADD COLUMN IF NOT EXISTS "subcategories" JSON DEFAULT '{}';`); } catch (e) { /* already exists — ignore */ }
    try { await sequelize.query(`ALTER TABLE "WaProducts" ADD COLUMN IF NOT EXISTS "subCategories" JSON DEFAULT '[]';`); } catch (e) { /* already exists — ignore */ }
    try { await sequelize.query(`ALTER TABLE "WaProducts" ADD COLUMN IF NOT EXISTS "isTrending" BOOLEAN DEFAULT false;`); } catch (e) { /* already exists — ignore */ }
    try { await sequelize.query(`ALTER TABLE "WaStores" ADD COLUMN IF NOT EXISTS "shoppableVideosAutoSlide" BOOLEAN DEFAULT false;`); } catch (e) { /* already exists — ignore */ }
    try { await sequelize.query(`ALTER TABLE "WaStores" ADD COLUMN IF NOT EXISTS "pincode" VARCHAR(255) DEFAULT NULL;`); } catch (e) { /* already exists — ignore */ }
    try { await sequelize.query(`ALTER TABLE "WaStores" ADD COLUMN IF NOT EXISTS "quotationConfig" JSON DEFAULT '{}';`); } catch (e) { /* already exists — ignore */ }

    // ── StoreItem enum & column type migration ──────────────────────────────
    // In PostgreSQL, StoreItems.itemType was initially created as an ENUM ('ai_tokens', 'messages', 'contacts', 'templates').
    // Add 'team_members' to the enum if type exists, and safely alter column to VARCHAR(50)
    // so it matches DataTypes.STRING(30) in StoreItem.js and never blocks any new top-up type.
    try {
        await sequelize.query(`ALTER TYPE "enum_StoreItems_itemType" ADD VALUE IF NOT EXISTS 'team_members';`);
    } catch (e) {
        if (e.message && !e.message.includes('already exists') && !e.message.includes('syntax error')) {
            try {
                await sequelize.query(`ALTER TYPE "enum_StoreItems_itemType" ADD VALUE 'team_members';`);
            } catch (err) { /* ignore fallback */ }
        }
    }
    try { await sequelize.query(`ALTER TABLE "StoreItems" ALTER COLUMN "itemType" TYPE VARCHAR(50) USING "itemType"::text;`); } catch (e) { /* ignore if table not created yet */ }
    try { await sequelize.query(`ALTER TABLE "StoreItems" ADD COLUMN IF NOT EXISTS "validityMonths" INTEGER DEFAULT 12;`); } catch (e) { /* ignore */ }
    try { await sequelize.query(`ALTER TABLE "Users" ADD COLUMN IF NOT EXISTS "extraTopupTeamMembers" INTEGER DEFAULT 0;`); } catch (e) { /* ignore */ }
    try { await sequelize.query(`ALTER TABLE "Users" ADD COLUMN IF NOT EXISTS "teamMemberTopupExpiry" TIMESTAMP WITH TIME ZONE DEFAULT NULL;`); } catch (e) { /* ignore */ }
    try { await sequelize.query(`ALTER TABLE "Users" ADD COLUMN IF NOT EXISTS "metaAccountAlert" JSON DEFAULT NULL;`); } catch (e) { /* ignore */ }

    // WhatsApp usage rows now record their WhatsApp account and number: the old unique index without
    // those columns would block a second account's rows, so drop it (sync adds the new one).
    try { await sequelize.query(`DROP INDEX IF EXISTS "wa_usage_dailies_user_id_date_pricing_category_pricing_type_cou";`); } catch (e) { /* ignore */ }

    // ── #31 Weak column types & duplicate indexes ───────────────────────────
    // Run BEFORE sync so the columns are already the target type/shape and sync
    // does not try to generate its own (and, for the text→bigint change, uncastable)
    // ALTER. Each statement is idempotent and independently guarded.
    //
    // 1) ChatMessages.mediaUrl: VARCHAR(255) → TEXT. Long signed CDN/media URLs
    //    overflowed 255 chars and were truncated. varchar→text is a safe, no-rewrite
    //    change in Postgres.
    try { await sequelize.query(`ALTER TABLE "ChatMessages" ALTER COLUMN "mediaUrl" TYPE TEXT;`); } catch (e) { /* already text / table not created yet — ignore */ }
    // 2) MessageLogs.metaTimestamp: VARCHAR → BIGINT (Unix epoch seconds). The USING
    //    expression coerces any non-numeric/empty legacy value to NULL so the cast can
    //    never fail on bad data (and so sync's own uncastable ALTER never runs). If the
    //    column is already BIGINT the `~` match errors and the catch makes it a no-op.
    try { await sequelize.query(`ALTER TABLE "MessageLogs" ALTER COLUMN "metaTimestamp" TYPE BIGINT USING (CASE WHEN "metaTimestamp" ~ '^[0-9]+$' THEN "metaTimestamp"::bigint ELSE NULL END);`); } catch (e) { /* already bigint / table not created yet — ignore */ }
    // 3) Drop the duplicate secondary indexes on messageId. Each table keeps the
    //    unique index created by the column's `unique: true`; these redundant copies
    //    (Sequelize default names) are removed. IF EXISTS → safe no-op if absent.
    try { await sequelize.query(`DROP INDEX IF EXISTS "chat_messages_message_id";`); } catch (e) { /* ignore */ }
    try { await sequelize.query(`DROP INDEX IF EXISTS "message_logs_message_id";`); } catch (e) { /* ignore */ }
}

module.exports = { runLegacySchemaPatches };
