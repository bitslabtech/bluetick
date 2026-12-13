// One row per key where the app assumes one (plan section 6, Phase 2):
//   - one Settings row per user
//   - one purchase row per user and add-on
//   - one contact per user and phone
//   - one live (not deleted) conversation per user and phone
// (One order number per store is already in 0002.)
//
// Each index is created only if the table has no duplicates for it. Otherwise it is skipped with a
// notice, so a database with duplicate test data (staging) can't fail at start-up. Production was
// cleaned on 12 Dec 2026, except one duplicate conversation still waiting for its approved merge: that
// index is skipped there for now, and the merge migration creates it.
//
// A skipped index shows up as missing in `npm run db:check-schema`. This migration is still recorded as
// done, so it won't retry by itself: a later migration has to create the index once the duplicates are gone.
//
// Built with CREATE UNIQUE INDEX CONCURRENTLY, so writes carry on while it builds. That can't run in a
// transaction, so each index is its own step, and each step is safe to repeat.
// The models don't declare these indexes on purpose: sequelize.sync() would try to create them on a
// database with duplicates and stop the start-up.
const INDEXES = [
    { name: 'settings_user_id_unique', table: 'Settings', columns: ['userId'] },
    { name: 'user_addons_user_id_addon_id_unique', table: 'UserAddons', columns: ['userId', 'addonId'] },
    { name: 'contacts_user_id_phone_unique', table: 'Contacts', columns: ['userId', 'phone'] },
    {
        name: 'conversations_user_id_phone_number_unique', table: 'Conversations',
        columns: ['userId', 'phoneNumber'], where: '"deletedAt" IS NULL',
    },
];

async function createUniqueIndexIfClean(sequelize, { name, table, columns, where }, log = console) {
    const q = (sql, replacements) => sequelize.query(sql, { replacements, type: sequelize.QueryTypes.SELECT });
    const cols = columns.map((c) => `"${c}"`).join(', ');
    const whereSql = where ? ` WHERE ${where}` : '';

    // A build that failed part-way leaves an invalid index behind; IF NOT EXISTS would then skip it for ever.
    const [found] = await q(
        `SELECT i.indisvalid AS valid FROM pg_class c JOIN pg_index i ON i.indexrelid = c.oid
         WHERE c.relname = :name AND c.relnamespace = 'public'::regnamespace`, { name });
    if (found && found.valid) return 'exists';
    if (found) await sequelize.query(`DROP INDEX CONCURRENTLY IF EXISTS "${name}"`);

    // NULLs never clash in a unique index, so rows with a NULL key column don't count as duplicates.
    const notNull = columns.map((c) => `"${c}" IS NOT NULL`).join(' AND ');
    const [dup] = await q(
        `SELECT count(*)::int AS groups FROM (SELECT 1 FROM "${table}"
         WHERE ${notNull}${where ? ` AND ${where}` : ''} GROUP BY ${cols} HAVING count(*) > 1) d`);
    if (dup.groups > 0) {
        log.warn(`[MIGRATIONS] NOTICE: ${name} not created: ${dup.groups} duplicate group(s) in "${table}" (${columns.join(', ')}).`);
        return 'skipped';
    }

    try {
        await sequelize.query(`CREATE UNIQUE INDEX CONCURRENTLY IF NOT EXISTS "${name}" ON "${table}" (${cols})${whereSql}`);
        return 'created';
    } catch (err) {
        // A duplicate written while the index was building (unique_violation): leave the table as it was.
        if (err.original && err.original.code === '23505') {
            await sequelize.query(`DROP INDEX CONCURRENTLY IF EXISTS "${name}"`);
            log.warn(`[MIGRATIONS] NOTICE: ${name} not created: a duplicate was written during the build.`);
            return 'skipped';
        }
        throw err;
    }
}

module.exports = {
    INDEXES,
    createUniqueIndexIfClean,
    async up({ context: { sequelize } }) {
        for (const index of INDEXES) {
            await createUniqueIndexIfClean(sequelize, index);
        }
    },
    async down({ context: { sequelize } }) {
        for (const { name } of INDEXES) {
            await sequelize.query(`DROP INDEX CONCURRENTLY IF EXISTS "${name}"`);
        }
    },
};
