// Database plan, Phase 5.3: 18 money and percentage columns change from FLOAT (double precision) to NUMERIC(12,2).
//
// Floats cannot hold 0.1 or 19.99 exactly, so sums and balances drift by fractions of a paisa and SUM() in SQL
// can differ from what the screen added up. NUMERIC(12,2) stores exactly two decimals (up to 9,999,999,999.99).
// Each value is rounded to two decimals as it is converted. The models read the column back as a plain number
// (models/moneyType.js), so no route or screen changes.
//
// Safety: before changing anything the migration looks for values that cannot fit (not a number, or 10 billion
// or more) and stops with a message naming the column. scripts/db-reports/check-money-columns.js shows the same
// facts read-only, so it can be run on production first. All 18 changes run in one transaction: all or none.
// The tables are small, but each ALTER rewrites its table, so take a Coolify backup before production.
// Undo: `down` changes the columns back to double precision (values keep the two-decimal rounding).
const COLUMNS = [
    // [table, column, default as SQL or null]
    ['Coupons', 'discountValue', null],
    ['Coupons', 'minPurchaseAmount', '0'],
    ['Coupons', 'maxDiscountCap', '0'],
    ['MetaAdCampaigns', 'dailyBudget', '500'],
    ['NfcOrders', 'amount', '0'],
    ['TechPartnerEarnings', 'planPrice', null],
    ['TechPartnerEarnings', 'commissionRate', '20'],
    ['TechPartnerEarnings', 'commissionAmount', null],
    ['TechPartners', 'commissionValue', '20'],
    ['TechPartners', 'totalPayouts', '0'],
    ['TechPartners', 'pendingBalance', '0'],
    ['TechPartnerPayouts', 'planPrice', null],
    ['TechPartnerPayouts', 'commissionValue', null],
    ['TechPartnerPayouts', 'commissionAmount', null],
    ['Transactions', 'amount', null],
    ['Transactions', 'discountApplied', '0'],
    ['Transactions', 'upgradeCredit', '0'],
    ['Users', 'techPartnerBalance', '0'],
];

const LIMIT = '10000000000'; // NUMERIC(12,2) holds below 10^10

module.exports = {
    COLUMNS,
    LIMIT,
    async up({ context: { sequelize } }) {
        const tooBig = [];
        for (const [table, col] of COLUMNS) {
            const [row] = await sequelize.query(
                `SELECT COUNT(*)::int AS n FROM "${table}" WHERE "${col}" IS NOT NULL
                   AND ("${col}" = 'NaN'::float8 OR "${col}" IN ('Infinity'::float8, '-Infinity'::float8) OR ABS("${col}") >= ${LIMIT})`,
                { type: sequelize.QueryTypes.SELECT });
            if (row.n > 0) tooBig.push(`${table}.${col} (${row.n} row${row.n === 1 ? '' : 's'})`);
        }
        if (tooBig.length) {
            throw new Error(`Cannot change to NUMERIC(12,2): values that are not numbers or are 10 billion or more in ${tooBig.join(', ')}. Fix those rows first.`);
        }
        await sequelize.transaction(async (transaction) => {
            for (const [table, col, def] of COLUMNS) {
                await sequelize.query(
                    `ALTER TABLE "${table}" ALTER COLUMN "${col}" DROP DEFAULT,
                        ALTER COLUMN "${col}" TYPE NUMERIC(12,2) USING ROUND("${col}"::numeric, 2)
                        ${def === null ? '' : `, ALTER COLUMN "${col}" SET DEFAULT ${def}`}`,
                    { transaction });
            }
        });
    },
    async down({ context: { sequelize } }) {
        await sequelize.transaction(async (transaction) => {
            for (const [table, col, def] of COLUMNS) {
                await sequelize.query(
                    `ALTER TABLE "${table}" ALTER COLUMN "${col}" DROP DEFAULT,
                        ALTER COLUMN "${col}" TYPE DOUBLE PRECISION USING "${col}"::double precision
                        ${def === null ? '' : `, ALTER COLUMN "${col}" SET DEFAULT ${def}`}`,
                    { transaction });
            }
        });
    },
};
