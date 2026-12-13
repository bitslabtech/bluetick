// Baseline: the production database structure as of 8 December 2026 (sql/0000-baseline.sql).
//
// - Empty database (a new install): creates every table, type, index and key from that file.
// - Existing database (production, staging, a developer's copy): changes nothing and is only recorded
//   as applied. Those databases already have this structure, built over time by sequelize.sync().
const fs = require('fs');
const path = require('path');

async function databaseHasTables(sequelize) {
    const [rows] = await sequelize.query(
        `SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'Users' LIMIT 1`
    );
    return rows.length > 0;
}

module.exports = {
    async up({ context: { sequelize } }) {
        if (await databaseHasTables(sequelize)) {
            console.log('[MIGRATIONS] 0000-baseline: existing database, recorded without changes.');
            return;
        }
        const sql = fs.readFileSync(path.join(__dirname, 'sql', '0000-baseline.sql'), 'utf8');
        await sequelize.transaction(async (transaction) => {
            await sequelize.query(sql, { transaction });
        });
    },
    // No down: removing the baseline would mean dropping every table.
};
