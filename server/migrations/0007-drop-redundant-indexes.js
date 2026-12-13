// Phase 2 clean-up (DB_OPTIMIZATION_PLAN.md section 6, "Drop"): indexes another index already covers.
// Each one costs time on every insert and update and serves nothing the other doesn't.
//
//   coupons_code                    same as the unique constraint "Coupons_code_key" (both UNIQUE (code))
//   contacts_user_id_phone          same columns as the unique contacts_user_id_phone_unique (0003)
//   contacts_user_id                covered by contacts_user_id_phone_unique (userId comes first)
//   message_logs_campaign_id        covered by message_logs_campaign_id_updated_at
//   chat_messages_conversation_id   covered by chat_messages_conversation_id_timestamp (0005)
//   conversations_user_id           covered by conversations_user_id_last_message_at (0005)
//   media_files_user_id             covered by media_files_user_id_source and media_files_user_id_media_type
//
// Every drop checks first that its covering index exists and is valid, so it can never leave a column
// with no index. DROP INDEX CONCURRENTLY doesn't block reads or writes.
//
// Undo: `down` builds them again (CONCURRENTLY).
const { createIndexConcurrently } = require('./0005-performance-indexes');

const DROPS = [
    { name: 'coupons_code', table: 'Coupons', on: '(code)', unique: true, coveredBy: 'Coupons_code_key' },
    { name: 'contacts_user_id_phone', table: 'Contacts', on: '("userId", phone)', coveredBy: 'contacts_user_id_phone_unique' },
    { name: 'contacts_user_id', table: 'Contacts', on: '("userId")', coveredBy: 'contacts_user_id_phone_unique' },
    { name: 'message_logs_campaign_id', table: 'MessageLogs', on: '("campaignId")', coveredBy: 'message_logs_campaign_id_updated_at' },
    { name: 'chat_messages_conversation_id', table: 'ChatMessages', on: '("conversationId")', coveredBy: 'chat_messages_conversation_id_timestamp' },
    { name: 'conversations_user_id', table: 'Conversations', on: '("userId")', coveredBy: 'conversations_user_id_last_message_at' },
    { name: 'media_files_user_id', table: 'MediaFiles', on: '("userId")', coveredBy: 'media_files_user_id_source' },
];

async function isValidIndex(sequelize, name) {
    const [row] = await sequelize.query(
        `SELECT i.indisvalid AS valid FROM pg_class c JOIN pg_index i ON i.indexrelid = c.oid
         WHERE c.relname = :name AND c.relnamespace = 'public'::regnamespace`,
        { replacements: { name }, type: sequelize.QueryTypes.SELECT });
    return !!(row && row.valid);
}

module.exports = {
    DROPS,
    async up({ context: { sequelize } }, log = console) {
        for (const { name, coveredBy } of DROPS) {
            if (!(await isValidIndex(sequelize, coveredBy))) {
                log.warn(`[MIGRATIONS] NOTICE: ${name} kept: the index that covers it (${coveredBy}) is missing.`);
                continue;
            }
            await sequelize.query(`DROP INDEX CONCURRENTLY IF EXISTS "${name}"`);
        }
    },
    async down({ context: { sequelize } }) {
        for (const { name, table, on, unique } of DROPS) {
            if (unique) {
                await sequelize.query(`CREATE UNIQUE INDEX CONCURRENTLY IF NOT EXISTS "${name}" ON "${table}" ${on}`);
            } else {
                await createIndexConcurrently(sequelize, { name, table, on });
            }
        }
    },
};
