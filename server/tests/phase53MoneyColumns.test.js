// Phase 5.3: 18 money / percentage columns are NUMERIC(12,2) and read back as plain numbers.
const fs = require('fs');
const path = require('path');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const { COLUMNS, LIMIT } = require('../migrations/0013-money-columns-numeric');

const MODEL_OF = { Coupons: 'Coupon', MetaAdCampaigns: 'MetaAdCampaign', NfcOrders: 'NfcOrder', TechPartnerEarnings: 'TechPartnerEarning',
    TechPartners: 'TechPartner', TechPartnerPayouts: 'TechPartnerPayout', Transactions: 'Transaction', Users: 'User' };

test('18 columns, one list used by the migration and the check script', () => {
    expect(COLUMNS).toHaveLength(18);
    expect(LIMIT).toBe('10000000000');
    expect(read('scripts/db-reports/check-money-columns.js')).toMatch(/require\('\.\.\/\.\.\/migrations\/0013-money-columns-numeric'\)/);
});

test.each(COLUMNS)('%s.%s is a money type in its model, and NUMERIC(12,2) in the expected schema', (table, col, def) => {
    const model = read(`models/${MODEL_OF[table]}.js`);
    expect(model).toMatch(new RegExp(`\\n\\s+${col}: \\{\\s*\\n\\s+\\.\\.\\.moneyType\\('${col}'\\),`));
    const schema = read('migrations/expected-schema.txt');
    const line = schema.split('\n').find((l) => l.startsWith(`column ${table}.${col} `));
    expect(line).toMatch(/numeric\(12,2\)/);
    if (def !== null) expect(line).toContain(`DEFAULT ${def}`);
    else expect(line).not.toContain('DEFAULT');
});

test('no float columns are left in the models', () => {
    for (const f of fs.readdirSync(path.join(__dirname, '..', 'models'))) {
        expect(read(`models/${f}`)).not.toMatch(/DataTypes\.(FLOAT|DOUBLE|REAL)/);
    }
});

describe('moneyType', () => {
    const { moneyType } = require('../models/moneyType');
    test('NUMERIC(12,2); text from Postgres becomes a number, null and undefined stay', () => {
        const t = moneyType('amount');
        expect(String(t.type)).toMatch(/DECIMAL\(12,2\)|DECIMAL\(12, 2\)/);
        const as = (v) => t.get.call({ getDataValue: () => v });
        expect(as('799.00')).toBe(799);
        expect(as('0.30')).toBe(0.3);
        expect(as(12.5)).toBe(12.5);
        expect(as(null)).toBeNull();
        expect(as(undefined)).toBeUndefined();
    });
});

describe('migration 0013', () => {
    const mig = require('../migrations/0013-money-columns-numeric');
    const fakeDb = (badColumn) => {
        const queries = [];
        const sequelize = {
            QueryTypes: { SELECT: 'SELECT' },
            query: jest.fn(async (sql, opts) => { queries.push(sql); if (opts && opts.type === 'SELECT') return [{ n: badColumn && sql.includes(badColumn) ? 2 : 0 }]; return []; }),
            transaction: async (fn) => fn('tx'),
        };
        return { sequelize, queries };
    };
    test('stops before changing anything when a value cannot fit, naming the column', async () => {
        const { sequelize, queries } = fakeDb('"Coupons" WHERE "discountValue"');
        await expect(mig.up({ context: { sequelize } })).rejects.toThrow(/Coupons\.discountValue \(2 rows\)/);
        expect(queries.some((q) => /ALTER TABLE/.test(q))).toBe(false);
    });
    test('changes all 18 in one transaction, rounding to two decimals and keeping each default', async () => {
        const { sequelize, queries } = fakeDb(null);
        await mig.up({ context: { sequelize } });
        const alters = queries.filter((q) => /ALTER TABLE/.test(q));
        expect(alters).toHaveLength(18);
        expect(alters.every((q) => /TYPE NUMERIC\(12,2\) USING ROUND\("\w+"::numeric, 2\)/.test(q))).toBe(true);
        expect(alters.find((q) => q.includes('"dailyBudget"'))).toMatch(/SET DEFAULT 500/);
        expect(alters.find((q) => q.includes('"Transactions" ALTER COLUMN "amount"'))).not.toMatch(/SET DEFAULT/);
    });
    test('down goes back to double precision', async () => {
        const { sequelize, queries } = fakeDb(null);
        await mig.down({ context: { sequelize } });
        expect(queries.filter((q) => /TYPE DOUBLE PRECISION/.test(q))).toHaveLength(18);
    });
});
