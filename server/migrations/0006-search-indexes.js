// Phase 2 search indexes (DB_OPTIMIZATION_PLAN.md section 6): contact search and inbox search use
// ILIKE '%text%', which a normal index can't serve, so every search read the account's whole table.
// Trigram indexes (the pg_trgm extension) serve those searches.
//
// pg_trgm ships with PostgreSQL and is a "trusted" extension, so the database owner can switch it on.
// If this server won't allow it, the indexes are skipped with a notice and the app works as before
// (searches just stay unindexed); `npm run db:check-schema` then lists them as missing.
//
// Built CONCURRENTLY, one index per step, safe to repeat (see 0005).
const { createIndexConcurrently } = require('./0005-performance-indexes');

const INDEXES = [
    { name: 'contacts_name_trgm', table: 'Contacts', using: 'gin', on: '(name gin_trgm_ops)' },
    { name: 'contacts_phone_trgm', table: 'Contacts', using: 'gin', on: '(phone gin_trgm_ops)' },
    { name: 'contacts_email_trgm', table: 'Contacts', using: 'gin', on: '(email gin_trgm_ops)' },
    { name: 'conversations_contact_name_trgm', table: 'Conversations', using: 'gin', on: '("contactName" gin_trgm_ops)' },
];

async function enableTrigrams(sequelize, log = console) {
    try {
        await sequelize.query('CREATE EXTENSION IF NOT EXISTS pg_trgm');
        return true;
    } catch (err) {
        log.warn(`[MIGRATIONS] NOTICE: search indexes not created: pg_trgm could not be enabled (${err.message}).`);
        return false;
    }
}

module.exports = {
    INDEXES,
    enableTrigrams,
    async up({ context: { sequelize } }) {
        if (!(await enableTrigrams(sequelize))) return;
        for (const index of INDEXES) await createIndexConcurrently(sequelize, index);
    },
    async down({ context: { sequelize } }) {
        // The extension stays: dropping it could break anything else that started using it.
        for (const { name } of INDEXES) await sequelize.query(`DROP INDEX CONCURRENTLY IF EXISTS "${name}"`);
    },
};
