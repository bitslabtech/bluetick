/**
 * Store categories with fixed ids: building rows from the name-based data, merging names that
 * differ only in case or spaces, keeping ids and slugs on re-runs, and the conversion only
 * touching stores it is told to. Models are stubbed; no database.
 */
const mockDb = { stores: [], products: [], categories: [], writes: 0 };
let mockSeq = 0;

jest.mock('../config/database', () => ({
    sequelize: { transaction: async (fn) => fn({ LOCK: { UPDATE: 'UPDATE' } }) },
}));
const mockPick = (row, attrs) => (attrs ? Object.fromEntries(attrs.map((a) => [a, row[a]])) : { ...row });
const mockIn = (v, x) => (Array.isArray(v) ? v.includes(x) : v === x);
jest.mock('../models/WaStore', () => ({
    findByPk: async (id, { attributes } = {}) => {
        const s = mockDb.stores.find((x) => x.id === id);
        if (!s) return null;
        return { ...mockPick(s, attributes), async update(f) { mockDb.writes += 1; Object.assign(s, f); Object.assign(this, f); } };
    },
}));
jest.mock('../models/WaProduct', () => ({
    findAll: async ({ where, attributes }) => mockDb.products.filter((p) => p.storeId === where.storeId).map((p) => mockPick(p, attributes)),
    update: async (f, { where }) => {
        mockDb.writes += 1;
        mockDb.products.filter((p) => p.storeId === where.storeId && mockIn(where.id, p.id)).forEach((p) => Object.assign(p, f));
    },
}));
jest.mock('../models/WaCategory', () => ({
    findAll: async ({ where }) => mockDb.categories.filter((c) => c.storeId === where.storeId).map((c) => ({ ...c })),
    destroy: async ({ where }) => { mockDb.writes += 1; mockDb.categories = mockDb.categories.filter((c) => !(c.storeId === where.storeId && mockIn(where.id, c.id))); },
    bulkCreate: async (rows) => { mockDb.writes += 1; rows.forEach((r) => mockDb.categories.push({ ...r })); },
    update: async (f, { where }) => { mockDb.writes += 1; mockDb.categories.filter((c) => c.id === where.id).forEach((c) => Object.assign(c, f)); },
}));

const { planStore, diffStore, syncStore, syncStoreQuietly, slugify } = require('../services/storeCategories');

const SEP = '\u0000';
const ids = () => { mockSeq += 1; return `id-${mockSeq}`; };

const STORE = {
    categories: ['Honey', 'Oils', ' honey '],
    categoryImages: { ' honey ': 'img-2' },
    hiddenCategories: ['Oils'],
    categoryDetails: { Honey: { description: 'Sweet', metaTitle: '', metaDesc: null } },
    subcategories: { Honey: [{ name: 'Raw', image: 'raw.png' }], Gone: [{ name: 'Z' }] },
};
const PRODUCTS = [
    { id: 'p1', category: 'honey', subCategories: ['Raw', 'raw '] },
    { id: 'p2', category: 'Ghee', subCategories: ['Desi'] },
    { id: 'p3', category: '', subCategories: ['X'] },
    { id: 'p4', category: null, subCategories: [] },
];

describe('planStore', () => {
    test('merges names that differ only in case or spaces; first spelling in the list wins', () => {
        const plan = planStore(STORE, PRODUCTS);
        expect([...plan.categories.values()].map((c) => c.name)).toEqual(['Honey', 'Oils', 'Ghee']);
        const honey = plan.categories.get('honey');
        expect(honey.variants).toEqual(['Honey', ' honey ', 'honey']);
        expect(honey.image).toBe('img-2'); // filled in from the other spelling
        expect(honey.description).toBe('Sweet');
        expect(honey.metaTitle).toBeNull();
        expect(plan.categories.get('oils').hidden).toBe(true);
        expect(plan.report.merged).toEqual(expect.arrayContaining([
            { name: 'Honey', variants: ['Honey', ' honey ', 'honey'] },
            { name: 'Honey › Raw', variants: ['Raw', 'raw '] },
        ]));
    });

    test('adds categories and subcategories found only on products, and reports the leftovers', () => {
        const plan = planStore(STORE, PRODUCTS);
        expect(plan.report.fromProducts).toEqual(['Ghee']);
        expect(plan.report.subsFromProducts).toEqual([{ category: 'Ghee', name: 'Desi' }]);
        expect(plan.report.staleSubcategoryParents).toEqual(['Gone']);
        expect(plan.report.productsWithSubsButNoCategory).toBe(1);
        expect(plan.subcategories.get(`honey${SEP}raw`)).toMatchObject({ name: 'Raw', image: 'raw.png', parentKey: 'honey' });
        expect(plan.links.get('p1')).toEqual({ categoryKey: 'honey', subKeys: [`honey${SEP}raw`] });
        expect(plan.links.get('p3')).toEqual({ categoryKey: null, subKeys: [] });
    });

    test('accepts JSON strings and ignores junk', () => {
        const plan = planStore({ categories: '["A", 5, "", null]', subcategories: 'not json' }, [{ id: 'x', category: 'A', subCategories: '["s"]' }]);
        expect([...plan.categories.keys()]).toEqual(['a']);
        expect(plan.links.get('x').subKeys).toEqual([`a${SEP}s`]);
    });
});

describe('diffStore', () => {
    test('a fresh store: rows with unique slugs, subcategories under their parent, products linked', () => {
        const plan = planStore(STORE, PRODUCTS);
        const d = diffStore(plan, [], PRODUCTS, ids);
        const byName = Object.fromEntries(d.creates.map((c) => [c.name, c]));
        expect(Object.keys(byName).sort()).toEqual(['Desi', 'Ghee', 'Honey', 'Oils', 'Raw']);
        expect(byName.Honey).toMatchObject({ parentId: null, slug: 'honey', image: 'img-2', hidden: false, position: 0 });
        expect(byName.Oils).toMatchObject({ slug: 'oils', hidden: true, position: 1 });
        expect(byName.Raw.parentId).toBe(byName.Honey.id);
        expect(byName.Desi.parentId).toBe(byName.Ghee.id);
        expect(d.updates).toEqual([]);
        expect(d.deletes).toEqual([]);
        expect(d.productUpdates).toEqual([
            { id: 'p1', categoryId: byName.Honey.id, subCategoryIds: [byName.Raw.id] },
            { id: 'p2', categoryId: byName.Ghee.id, subCategoryIds: [byName.Desi.id] },
        ]); // p3 and p4 have no category and were already unlinked
    });

    test('running again changes nothing, and existing rows keep their id and slug', () => {
        const plan = planStore(STORE, PRODUCTS);
        const first = diffStore(plan, [], PRODUCTS, ids);
        const rows = first.creates.map((c) => ({ ...c, slug: c.name === 'Honey' ? 'my-honey' : c.slug }));
        const linked = PRODUCTS.map((p) => {
            const u = first.productUpdates.find((x) => x.id === p.id);
            return u ? { ...p, categoryId: u.categoryId, subCategoryIds: u.subCategoryIds } : p;
        });
        const again = diffStore(plan, rows, linked, ids);
        expect(again).toMatchObject({ creates: [], updates: [], deletes: [], productUpdates: [] });
        expect(again.idsByKey.get('honey')).toBe(first.idsByKey.get('honey'));
    });

    test('changed details update the row; removed categories are deleted', () => {
        const rows = [
            { id: 'h', parentId: null, name: 'Honey', slug: 'honey', image: null, description: null, metaTitle: null, metaDesc: null, hidden: false, position: 0 },
            { id: 'old', parentId: null, name: 'Old', slug: 'old', hidden: false, position: 1 },
        ];
        const d = diffStore(planStore({ categories: ['Honey'], categoryImages: { Honey: 'new.png' } }, []), rows, [], ids);
        expect(d.updates).toEqual([{ id: 'h', changes: { image: 'new.png' } }]);
        expect(d.deletes).toEqual(['old']);
    });

    test('duplicate rows already in the table collapse into one; their subcategories move to it', () => {
        const rows = [
            { id: 'h1', parentId: null, name: 'Honey', slug: 'honey', hidden: false, position: 0 },
            { id: 'h2', parentId: null, name: 'honey', slug: 'honey-2', hidden: false, position: 1 },
            { id: 's1', parentId: 'h2', name: 'Raw', slug: 'raw', hidden: false, position: 0 },
        ];
        const d = diffStore(planStore({ categories: ['Honey'], subcategories: { Honey: ['Raw'] } }, []), rows, [], ids);
        expect(d.deletes).toEqual(['h2']);
        expect(d.creates).toEqual([]);
        expect(d.updates).toEqual([{ id: 's1', changes: { parentId: 'h1' } }]);
    });

    test('slugs stay unique and keep non-Latin letters', () => {
        const d = diffStore(planStore({ categories: ['Café', 'Cafe', 'मसाले', '!!!'] }, []), [], [], ids);
        expect(d.creates.map((c) => c.slug)).toEqual(['cafe', 'cafe-2', 'मसाले', 'category']);
        expect(slugify('  Dry Fruits & Nuts ')).toBe('dry-fruits-nuts');
    });
});

describe('syncStore', () => {
    beforeEach(() => {
        mockDb.stores = [
            { id: 's1', name: 'Bee', slug: 'bee', ...STORE, categoryIdsSyncedAt: null },
            { id: 's2', name: 'Other', slug: 'other', categories: ['Tea'], categoryIdsSyncedAt: null },
        ];
        mockDb.products = [...PRODUCTS.map((p) => ({ ...p, storeId: 's1', categoryId: null, subCategoryIds: [] })), { id: 'q1', storeId: 's2', category: 'Tea', subCategories: [] }];
        mockDb.categories = [];
        mockDb.writes = 0;
    });

    test('save hooks skip a store that was not converted yet', async () => {
        expect(await syncStore('s1', { apply: true })).toEqual({ storeId: 's1', skipped: 'not converted' });
        expect(mockDb.writes).toBe(0);
    });

    test('dry run reports and writes nothing', async () => {
        const r = await syncStore('s1', { force: true });
        expect(r).toMatchObject({ storeSlug: 'bee', alreadyConverted: false, categories: 3, subcategories: 2, create: 5, relinkProducts: 2 });
        expect(r.slugs).toEqual([{ name: 'Honey', slug: 'honey' }, { name: 'Oils', slug: 'oils' }, { name: 'Ghee', slug: 'ghee' }]);
        expect(mockDb.writes).toBe(0);
        expect(mockDb.categories).toEqual([]);
    });

    test('apply converts one store only, marks it, and a second run changes nothing', async () => {
        const r = await syncStore('s1', { apply: true, force: true });
        expect(r.create).toBe(5);
        expect(mockDb.categories.every((c) => c.storeId === 's1')).toBe(true);
        expect(mockDb.stores[0].categoryIdsSyncedAt).toBeInstanceOf(Date);
        expect(mockDb.stores[1].categoryIdsSyncedAt).toBeNull();
        const honey = mockDb.categories.find((c) => c.name === 'Honey');
        expect(mockDb.products.find((p) => p.id === 'p1').categoryId).toBe(honey.id);
        expect(mockDb.products.find((p) => p.id === 'q1').categoryId).toBeUndefined(); // other store untouched
        // name fields are never changed
        expect(mockDb.stores[0].categories).toEqual(['Honey', 'Oils', ' honey ']);
        expect(mockDb.products.find((p) => p.id === 'p1').category).toBe('honey');

        mockDb.writes = 0;
        const again = await syncStore('s1', { apply: true });
        expect(again).toMatchObject({ alreadyConverted: true, create: 0, update: 0, delete: 0, relinkProducts: 0 });
        expect(mockDb.writes).toBe(0);
    });

    test('after conversion, a new category on a product gets a row and the product its id', async () => {
        await syncStore('s1', { apply: true, force: true });
        mockDb.products.push({ id: 'p5', storeId: 's1', category: 'Jam', subCategories: [], categoryId: null, subCategoryIds: [] });
        const r = await syncStoreQuietly('s1');
        expect(r.create).toBe(1);
        const jam = mockDb.categories.find((c) => c.name === 'Jam');
        expect(mockDb.products.find((p) => p.id === 'p5').categoryId).toBe(jam.id);
    });

    test('a new store (force) starts on ids: not converted without it, converted and linked with it', async () => {
        expect(await syncStoreQuietly('s2')).toEqual({ storeId: 's2', skipped: 'not converted' });
        expect(mockDb.stores[1].categoryIdsSyncedAt).toBeNull();
        const r = await syncStoreQuietly('s2', { force: true });
        expect(r).toMatchObject({ create: 1 });
        expect(mockDb.stores[1].categoryIdsSyncedAt).toBeInstanceOf(Date);
        const tea = mockDb.categories.find((c) => c.name === 'Tea');
        expect(mockDb.products.find((p) => p.id === 'q1').categoryId).toBe(tea.id);
    });

    test('the create-store route converts the new store, and a failure there never fails the creation', () => {
        const src = require('fs').readFileSync(require('path').join(__dirname, '..', 'routes', 'wastore.js'), 'utf8');
        const create = src.slice(src.indexOf('const newStore = await WaStore.create('), src.indexOf("res.status(201).json(maskStoreSecrets(newStore))"));
        expect(create).toMatch(/await syncCategoryIds\(newStore\.id, \{ force: true \}\)/);
        expect(create).toMatch(/newStore\.reload\(\)/);
    });

    test('a failure in a save hook is logged, not thrown', async () => {
        const spy = jest.spyOn(console, 'error').mockImplementation(() => {});
        mockDb.stores[0].categoryIdsSyncedAt = new Date();
        const WaCategory = require('../models/WaCategory');
        const orig = WaCategory.findAll;
        WaCategory.findAll = async () => { throw new Error('db down'); };
        await expect(syncStoreQuietly('s1')).resolves.toBeNull();
        expect(spy).toHaveBeenCalled();
        WaCategory.findAll = orig;
        spy.mockRestore();
    });
});

describe('reading by id (stage 2)', () => {
    const { buildCategoryIndex, projectStoreCategories, projectProductCategories } = require('../services/storeCategories');
    const rows = [
        { id: 'c2', parentId: null, name: 'Oils', slug: 'oils', hidden: true, position: 1 },
        { id: 'c1', parentId: null, name: 'Pure Honey', slug: 'honey', image: 'h.png', description: 'Sweet', metaTitle: 'Buy honey', hidden: false, position: 0 },
        { id: 's2', parentId: 'c1', name: 'Forest', slug: 'forest', position: 1 },
        { id: 's1', parentId: 'c1', name: 'Raw', slug: 'raw', image: 'r.png', position: 0 },
    ];
    const idx = buildCategoryIndex(rows);

    test('orders by position and finds by exact name, then case/spaces, then slug', () => {
        expect(idx.top.map((r) => r.id)).toEqual(['c1', 'c2']);
        expect(idx.childrenOf('c1').map((r) => r.name)).toEqual(['Raw', 'Forest']);
        expect(idx.find('Pure Honey').id).toBe('c1');
        expect(idx.find(' pure  honey ').id).toBe('c1');
        expect(idx.find('honey').id).toBe('c1'); // old name still works through the slug
        expect(idx.find('raw', 'c1').id).toBe('s1');
        expect(idx.find('Raw')).toBeNull(); // subcategories are only found under their parent
        expect(idx.find('Nope')).toBeNull();
    });

    test('a product\'s category comes from its id; its old saved name is ignored', () => {
        const p = { id: 'p', category: 'Honey', subCategories: ['raw'], categoryId: 'c1', subCategoryIds: ['s2', 's1', 'gone'] };
        expect(projectProductCategories({ ...p }, idx)).toMatchObject({ category: 'Pure Honey', subCategories: ['Forest', 'Raw'] });
        // ids missing (e.g. a sync failed): fall back to the name
        expect(projectProductCategories({ id: 'q', category: 'pure honey', subCategories: ['RAW'] }, idx)).toMatchObject({ category: 'Pure Honey', subCategories: ['Raw'] });
        // not converted: unchanged
        expect(projectProductCategories({ ...p }, null)).toEqual(p);
    });

    test('store fields are rebuilt from the rows in the shapes the storefront reads', () => {
        const s = projectStoreCategories({
            categories: ['Honey', 'Oils'], categoryImages: { Honey: 'old.png' }, hiddenCategories: [],
            featuredCategories: ['honey', 'Unknown'], homepageCollections: '["oils"]',
        }, idx);
        expect(s.categories).toEqual(['Pure Honey', 'Oils']);
        expect(s.categoryImages).toEqual({ 'Pure Honey': 'h.png' });
        expect(s.hiddenCategories).toEqual(['Oils']);
        expect(s.categoryDetails).toEqual({ 'Pure Honey': { description: 'Sweet', metaTitle: 'Buy honey', metaDesc: '' } });
        expect(s.subcategories).toEqual({ 'Pure Honey': [
            { name: 'Raw', image: 'r.png', description: '', metaTitle: '', metaDesc: '' },
            { name: 'Forest', image: '', description: '', metaTitle: '', metaDesc: '' },
        ] });
        expect(s.featuredCategories).toEqual(['Pure Honey', 'Unknown']);
        expect(s.homepageCollections).toEqual(['Oils']);
        expect(s.categoryTree[0]).toMatchObject({ id: 'c1', name: 'Pure Honey', slug: 'honey', hidden: false, children: [{ id: 's1', slug: 'raw' }, { id: 's2' }] });
        // not converted: unchanged
        const raw = { categories: ['A'] };
        expect(projectStoreCategories(raw, null)).toEqual({ categories: ['A'] });
    });
});

describe('store and product screens read the rows (database plan, step 2)', () => {
    const src = require('fs').readFileSync(require('path').join(__dirname, '..', 'routes', 'wastore.js'), 'utf8');

    test('the store list, by-slug and product list routes project from the rows before replying', () => {
        expect(src).toMatch(/const withCategoryRows = async \(storeJson\) => \{/);
        const list = src.slice(src.indexOf("router.get('/', async"), src.indexOf("router.get('/payment-gateway-status'"));
        expect(list).toMatch(/stores\.map\(\(s\) => withCategoryRows\(maskStoreSecrets\(s\)\)\)/);
        const bySlug = src.slice(src.indexOf("router.get('/by-slug/:slug'"), src.indexOf('// Create new store'));
        expect(bySlug).toMatch(/await withCategoryRows\(maskStoreSecrets\(store\)\)/);
        const products = src.slice(src.indexOf("router.get('/:storeId/products', auth"), src.indexOf('// Create product'));
        expect(products).toMatch(/products\.map\(\(p\) => projectProductCategories\(p\.toJSON\(\), idx\)\)/);
    });

    test('withCategoryRows projects a converted store and leaves one not converted alone', async () => {
        jest.resetModules();
        const WaCategory = require('../models/WaCategory');
        const rows = [{ id: 'c1', parentId: null, name: 'Tea', slug: 'tea', hidden: false, position: 0 }];
        const origFindAll = WaCategory.findAll;
        WaCategory.findAll = async () => rows;
        try {
            const { loadCategoryIndex, projectStoreCategories } = require('../services/storeCategories');
            const withCategoryRows = async (storeJson) => {
                const idx = await loadCategoryIndex(storeJson);
                return idx ? projectStoreCategories(storeJson, idx) : storeJson;
            };
            const converted = await withCategoryRows({ id: 's1', categoryIdsSyncedAt: new Date(), categories: ['old name'] });
            expect(converted.categories).toEqual(['Tea']);
            expect(converted.categoryTree[0]).toMatchObject({ name: 'Tea', slug: 'tea' });
            const notConverted = await withCategoryRows({ id: 's2', categoryIdsSyncedAt: null, categories: ['Kept as is'] });
            expect(notConverted).toEqual({ id: 's2', categoryIdsSyncedAt: null, categories: ['Kept as is'] });
        } finally {
            WaCategory.findAll = origFindAll;
        }
    });
});
