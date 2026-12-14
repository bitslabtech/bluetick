// Phase 5e.1 (DB_OPTIMIZATION_PLAN.md, "Batch 5e in detail"): the fields a campaign recipient keeps in
// MessageLogs move onto the OutboundMessages ledger row, so the recipient list can later be read from
// the ledger and MessageLogs can go (about a third of message rows).
//
//   inboxPayload   the rendered inbox card cached at send time (read on first delivery)
//   retryCount     frequency-cap (131049) retries done so far
//   retryAfter     earliest time of the next retry
//   clickedButton  the quick-reply button the customer pressed
//   metaTimestamp  Meta's time of the latest status, Unix seconds
//
// Release 1 only adds the columns and keeps them in step (services/outbound/recipientExtras.js);
// nothing reads them yet. Every column is nullable or has a constant default, so Postgres adds them
// without rewriting the table. Undo: `down` drops them (MessageLogs is untouched).
const COLUMNS = [
    ['inboxPayload', 'TEXT'],
    ['retryCount', 'INTEGER NOT NULL DEFAULT 0'],
    ['retryAfter', 'TIMESTAMP WITH TIME ZONE'],
    ['clickedButton', 'VARCHAR(255)'],
    ['metaTimestamp', 'BIGINT'],
];

module.exports = {
    COLUMNS,
    async up({ context: { sequelize } }) {
        for (const [name, type] of COLUMNS) {
            await sequelize.query(`ALTER TABLE "OutboundMessages" ADD COLUMN IF NOT EXISTS "${name}" ${type}`);
        }
    },
    async down({ context: { sequelize } }) {
        for (const [name] of COLUMNS) {
            await sequelize.query(`ALTER TABLE "OutboundMessages" DROP COLUMN IF EXISTS "${name}"`);
        }
    },
};
