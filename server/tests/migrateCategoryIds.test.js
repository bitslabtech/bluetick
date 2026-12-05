/**
 * The conversion command: dry run unless --apply, stops if the new table/columns are missing,
 * and can be limited to one store. Database and service are stubbed.
 */
let mockTables = ['WaStores', 'WaProducts', 'WaCategories'];
let mockProductCols = { categoryId: {}, subCategoryIds: {} };
const mockStores = [{ id: '11111111-1111-4111-8111-111111111111', slug: 'bee' }, { id: '22222222-2222-4222-8222-222222222222', slug: 'tea' }];
const mockSync = jest.fn(async (id, opts) => ({
    storeId: id, storeSlug: mockStores.find((s) => s.id === id).slug, alreadyConverted: false, products: 2, categories: 1, subcategories: 0,
    create: 1, update: 0, delete: 0, relinkProducts: 2, slugs: [], report: { merged: [{ name: 'Honey', variants: ['Honey', 'honey'] }], fromProducts: [], subsFromProducts: [], staleSubcategoryParents: [], productsWithSubsButNoCategory: 0 },
    opts,
}));

jest.mock('dotenv', () => ({ config: () => ({}) }));
jest.mock('../config/database', () => ({
    sequelize: {
        authenticate: async () => {},
        close: async () => {},
        getQueryInterface: () => ({
            showAllTables: async () => mockTables,
            describeTable: async (t) => (t === 'WaProducts' ? mockProductCols : t === 'WaCategories' ? { aliases: {} } : { categoryIdsSyncedAt: {} }),
        }),
    },
}));
jest.mock('../models/WaStore', () => ({
    findAll: async ({ where }) => {
        const or = where[Object.getOwnPropertySymbols(where)[0]];
        if (!or) return mockStores;
        return mockStores.filter((s) => or.some((c) => (c.slug && c.slug === s.slug) || (c.id && c.id === s.id)));
    },
}));
jest.mock('../models/WaProduct', () => ({}));
jest.mock('../models/WaCategory', () => ({}));
jest.mock('../services/storeCategories', () => ({ syncStore: (...a) => mockSync(...a) }));

const { main } = require('../commands/migrateCategoryIds');
const run = async (argv) => {
    process.argv = ['node', 'migrateCategoryIds.js', ...argv];
    const out = [];
    const log = jest.spyOn(console, 'log').mockImplementation((...a) => out.push(a.join(' ')));
    const err = jest.spyOn(console, 'error').mockImplementation((...a) => out.push(a.join(' ')));
    const code = await main();
    log.mockRestore(); err.mockRestore();
    return { code, out: out.join('\n') };
};

beforeEach(() => {
    mockSync.mockClear();
    mockTables = ['WaStores', 'WaProducts', 'WaCategories'];
    mockProductCols = { categoryId: {}, subCategoryIds: {} };
});

test('dry run by default: every store, nothing applied, merges listed', async () => {
    const { code, out } = await run([]);
    expect(code).toBe(0);
    expect(mockSync).toHaveBeenCalledTimes(2);
    mockSync.mock.calls.forEach(([, opts]) => expect(opts).toEqual({ apply: false, force: true }));
    expect(out).toContain('DRY RUN (nothing is written)');
    expect(out).toContain('merged: "Honey" + "honey" -> "Honey"');
    expect(out).toContain('run again with --apply');
});

test('--apply writes, and --store limits it to one store', async () => {
    const { code, out } = await run(['--apply', '--store', 'tea']);
    expect(code).toBe(0);
    expect(mockSync).toHaveBeenCalledTimes(1);
    expect(mockSync).toHaveBeenCalledWith('22222222-2222-4222-8222-222222222222', { apply: true, force: true });
    expect(out).toContain('APPLYING');
});

test('stops before touching anything when the new table or columns are missing', async () => {
    mockProductCols = {};
    const { code, out } = await run(['--apply']);
    expect(code).toBe(1);
    expect(mockSync).not.toHaveBeenCalled();
    expect(out).toContain('start the server once');
});

test('an unknown store is an error', async () => {
    const { code } = await run(['--store', 'nope']);
    expect(code).toBe(1);
    expect(mockSync).not.toHaveBeenCalled();
});
