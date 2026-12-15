// Check before the money columns change from FLOAT to NUMERIC(12,2) (database plan, Phase 5.3, migration 0013).
// READ-ONLY: it only runs SELECTs. Output is table, column and counts only: no amounts, names or ids.
//
// For each of the 18 columns: rows, rows with a value, rows that cannot be converted (not a number, or
// 10 billion or more: the migration would stop on these), and rows with more than two decimals (these are
// rounded to two decimals by the change; shown so the size of the rounding is known).
//
// How to run: Coolify -> the app (server) -> Terminal:
//   node scripts/db-reports/check-money-columns.js
// "Cannot be converted: 0" for every column means the migration will go through.
require('dotenv').config();

(async () => {
    const { sequelize } = require('../../config/database');
    const { COLUMNS, LIMIT } = require('../../migrations/0013-money-columns-numeric');
    let blocked = 0;
    let rounded = 0;
    console.log('table.column                          rows  with value  cannot convert  more than 2 decimals');
    for (const [table, col] of COLUMNS) {
        const [r] = await sequelize.query(
            `SELECT COUNT(*)::int AS rows,
                    COUNT("${col}")::int AS "withValue",
                    COUNT(*) FILTER (WHERE "${col}" = 'NaN'::float8 OR "${col}" IN ('Infinity'::float8, '-Infinity'::float8) OR ABS("${col}") >= ${LIMIT})::int AS bad,
                    COUNT(*) FILTER (WHERE "${col}" IS NOT NULL AND "${col}" NOT IN ('NaN'::float8, 'Infinity'::float8, '-Infinity'::float8)
                                       AND ABS("${col}") < ${LIMIT} AND ROUND("${col}"::numeric, 2) <> "${col}"::numeric)::int AS decimals
               FROM "${table}"`,
            { type: sequelize.QueryTypes.SELECT });
        blocked += r.bad;
        rounded += r.decimals;
        console.log(`${(table + '.' + col).padEnd(36)} ${String(r.rows).padStart(5)} ${String(r.withValue).padStart(11)} ${String(r.bad).padStart(15)} ${String(r.decimals).padStart(21)}`);
    }
    console.log('');
    console.log(`Cannot be converted: ${blocked}`);
    console.log(`Values rounded to two decimals by the change: ${rounded}`);
    await sequelize.close();
})().catch((err) => { console.error('Check failed:', err.message); process.exit(1); });
