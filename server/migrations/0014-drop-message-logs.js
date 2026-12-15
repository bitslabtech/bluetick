// Database plan, Phase 5e.3 part 2: drop the MessageLogs table.
//
// Since 15 Dec 2026 no code writes or reads MessageLogs: every campaign recipient is a row in OutboundMessages
// (recipient list, retry fields, inbox card, button presses all live there; migrations 0009 and 0011).
// The table only holds history from before that date, and the same facts are on the ledger rows.
//
// Take a Coolify backup first: dropping a table cannot be undone except from a backup.
// Undo: `down` builds the table again, empty (the rows are not restored; use the backup for them).
module.exports = {
    async up({ context: { sequelize } }) {
        await sequelize.query(`DROP TABLE IF EXISTS "MessageLogs"`);
    },
    async down({ context: { sequelize } }) {
        await sequelize.transaction(async (t) => {
            const q = (sql) => sequelize.query(sql, { transaction: t });
            await q(`CREATE TABLE IF NOT EXISTS "MessageLogs" (
                id uuid NOT NULL,
                "messageId" character varying(255),
                status character varying(255) DEFAULT 'PENDING'::character varying,
                phone character varying(255) NOT NULL,
                "contactId" uuid,
                "campaignId" uuid NOT NULL,
                error text,
                "metaTimestamp" bigint,
                "clickedButton" character varying(255),
                "retryCount" integer NOT NULL DEFAULT 0,
                "retryAfter" timestamp with time zone,
                "errorCode" integer,
                "inboxPayload" text,
                "createdAt" timestamp with time zone NOT NULL,
                "updatedAt" timestamp with time zone NOT NULL,
                CONSTRAINT "MessageLogs_pkey" PRIMARY KEY (id),
                CONSTRAINT "MessageLogs_messageId_key" UNIQUE ("messageId"),
                CONSTRAINT "MessageLogs_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Messages"(id) ON UPDATE CASCADE ON DELETE CASCADE
            )`);
            await q(`CREATE INDEX IF NOT EXISTS message_logs_campaign_id_updated_at ON "MessageLogs" USING btree ("campaignId", "updatedAt")`);
        });
    },
};
