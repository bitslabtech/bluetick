/**
 * Deleting a store (services/StoreDeletion, plan bug 5.1): every row of the store goes, children before
 * the store row, all in one transaction. Checked on real Postgres by hand too: a failure at the last
 * step leaves every row in place.
 */
const mockQueries = [];
const mockTransactions = [];
jest.mock('../config/database', () => ({
    sequelize: {
        QueryTypes: { SELECT: 'SELECT' },
        transaction: async (fn) => { mockTransactions.push('own'); return fn('own-tx'); },
        query: async (sql, opts = {}) => {
            mockQueries.push({ sql, transaction: opts.transaction, ids: opts.replacements?.ids });
            if (opts.type === 'SELECT') return [{ products: 3, orders: 2, quotations: 1, customers: 4, coupons: 0 }];
            return [[], { rowCount: 2 }];
        },
    },
}));

const { deleteStores, countStoreContents, STORE_TABLES } = require('../services/StoreDeletion');

beforeEach(() => { mockQueries.length = 0; mockTransactions.length = 0; });

test('every table with a storeId is emptied before the store row, inside one transaction', async () => {
    const deleted = await deleteStores(['s1', 's1', null]);
    const tables = mockQueries.map((q) => q.sql.match(/DELETE FROM "(\w+)"/)[1]);
    expect(tables).toEqual([...STORE_TABLES, 'WaStores']);
    expect(STORE_TABLES).toEqual(expect.arrayContaining(['WaOrders', 'WaQuotations', 'StoreCustomers', 'WaStoreCoupons', 'WaProducts', 'WaCategories']));
    expect(mockTransactions).toEqual(['own']);
    expect(mockQueries.every((q) => q.transaction === 'own-tx')).toBe(true);
    expect(mockQueries[0].ids).toEqual(['s1']);
    expect(deleted).toEqual({ WaOrders: 2, WaQuotations: 2, StoreCustomers: 2, WaStoreCoupons: 2, WaProducts: 2, WaCategories: 2, WaStores: 2 });
});

test('uses the caller\'s transaction when given one; does nothing for no stores', async () => {
    await deleteStores(['s1'], { transaction: 'caller-tx' });
    expect(mockTransactions).toEqual([]);
    expect(mockQueries.every((q) => q.transaction === 'caller-tx')).toBe(true);
    mockQueries.length = 0;
    expect((await deleteStores([])).WaStores).toBe(0);
    expect(mockQueries).toEqual([]);
});

test('the warning counts what the store holds', async () => {
    expect(await countStoreContents('s1')).toEqual({ products: 3, orders: 2, quotations: 1, customers: 4, coupons: 0 });
});

test('every store table in the expected schema is covered', () => {
    const fs = require('fs');
    const schema = fs.readFileSync(require('path').join(__dirname, '..', 'migrations', 'expected-schema.txt'), 'utf8');
    // A table whose storeId foreign key is ON DELETE CASCADE (WaStoreCounters) goes with the store row by itself
    const cascades = new Set([...schema.matchAll(/^constraint (\w+): f FOREIGN KEY \("storeId"\) REFERENCES "WaStores"\(id\) .*ON DELETE CASCADE/gm)].map((m) => m[1]));
    const allWithStoreId = [...schema.matchAll(/^column (\w+)\.storeId /gm)].map((m) => m[1]);
    const withStoreId = allWithStoreId.filter((t) => !cascades.has(t)).sort();
    // Every table without the cascade is deleted explicitly; the list may also name a cascading one
    // (WaCategories, key added in migration 0019), but nothing that has no storeId
    expect(withStoreId.filter((t) => !STORE_TABLES.includes(t))).toEqual([]);
    expect([...STORE_TABLES].filter((t) => !allWithStoreId.includes(t))).toEqual([]);
});
