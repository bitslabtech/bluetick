// Structure that staging (the code) has and the production baseline doesn't, as of 12 December 2026.
// Until now these came from sequelize.sync() and the start-up patches (utils/legacySchemaPatches.js, removed 17 Dec 2026).
// Every statement is safe to run on a database that already has the change (staging does).
module.exports = {
    async up({ context: { sequelize } }) {
        await sequelize.transaction(async (transaction) => {
            const q = (sql) => sequelize.query(sql, { transaction });

            // Users: account alerts, session revoke, team member on/off
            await q(`ALTER TABLE "Users" ADD COLUMN IF NOT EXISTS "metaAccountAlert" JSON`);
            await q(`ALTER TABLE "Users" ADD COLUMN IF NOT EXISTS "sessionsRevokedAt" TIMESTAMP WITH TIME ZONE`);
            await q(`ALTER TABLE "Users" ADD COLUMN IF NOT EXISTS "teamMemberDisabled" BOOLEAN DEFAULT false`);
            await q(`ALTER TABLE "Users" ADD COLUMN IF NOT EXISTS "teamMemberDisabledAt" TIMESTAMP WITH TIME ZONE`);

            // WebhookEvents: durable inbox for incoming webhooks
            await q(`DO $$ BEGIN
                CREATE TYPE "enum_WebhookEvents_status" AS ENUM ('PENDING', 'DONE', 'FAILED');
            EXCEPTION WHEN duplicate_object THEN NULL; END $$`);
            await q(`CREATE TABLE IF NOT EXISTS "WebhookEvents" (
                id uuid NOT NULL,
                source character varying(32) DEFAULT 'whatsapp'::character varying NOT NULL,
                "eventHash" character varying(64) NOT NULL,
                "routeUserId" character varying(255),
                payload jsonb,
                status "enum_WebhookEvents_status" DEFAULT 'PENDING'::"enum_WebhookEvents_status" NOT NULL,
                attempts integer DEFAULT 0 NOT NULL,
                "lastError" text,
                "processedAt" timestamp with time zone,
                "createdAt" timestamp with time zone NOT NULL,
                "updatedAt" timestamp with time zone NOT NULL,
                CONSTRAINT "WebhookEvents_pkey" PRIMARY KEY (id),
                CONSTRAINT "WebhookEvents_eventHash_key" UNIQUE ("eventHash")
            )`);
            await q(`CREATE INDEX IF NOT EXISTS webhook_events_status ON "WebhookEvents" USING btree (status)`);
            await q(`CREATE INDEX IF NOT EXISTS webhook_events_created_at ON "WebhookEvents" USING btree ("createdAt")`);

            // Long media links were cut at 255 characters
            await q(`ALTER TABLE "ChatMessages" ALTER COLUMN "mediaUrl" TYPE TEXT`);

            // WhatsApp event time as a number; anything that isn't digits becomes NULL
            await q(`DO $$ BEGIN
                IF (SELECT data_type FROM information_schema.columns
                    WHERE table_schema = 'public' AND table_name = 'MessageLogs' AND column_name = 'metaTimestamp') <> 'bigint' THEN
                    ALTER TABLE "MessageLogs" ALTER COLUMN "metaTimestamp" TYPE BIGINT
                        USING (CASE WHEN "metaTimestamp" ~ '^[0-9]+$' THEN "metaTimestamp"::bigint ELSE NULL END);
                END IF;
            END $$`);

            // Duplicate indexes on messageId (each table keeps its unique constraint)
            await q(`DROP INDEX IF EXISTS "chat_messages_message_id"`);
            await q(`DROP INDEX IF EXISTS "message_logs_message_id"`);
        });
    },
    // No down: the app on this version needs these columns and the WebhookEvents table.
};
