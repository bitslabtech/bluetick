/**
 * Stage 3: the owner edits a converted store's categories by id. A rename keeps the id and slug,
 * keeps the old name for old links, and rewrites every saved name (store lists, featured
 * categories, collections, menu links, products), so the name-based sync finds nothing to do.
 * Models are stubbed in memory; no database.
 */
const mockDb = { stores: [], products: [], categories: [] };
let mockSeq = 0;

// The reorder is one SQL UPDATE ... SET "position" = CASE "id" WHEN :id0 THEN 2 ... (Phase 3 batch 5):
// the stub applies those WHEN pairs to the in-memory rows.
const mockSetPositions = (sql, r) => {
    for (const [, key, pos] of sql.matchAll(/WHEN :(id\d+) THEN (\d+)/g)) {
        const c = mockDb.categories.find((x) => x.id === r[key] && x.storeId === r.storeId);
        if (c) c.position = Number(pos);
    }
};
jest.mock('../config/database', () => ({
    sequelize: {
        transaction: async (fn) => fn({ LOCK: { UPDATE: 'UPDATE' } }),
        query: async (sql, { replacements }) => mockSetPositions(sql, replacements),
    },
}));
const mockPick = (row, attrs) => (attrs ? Object.fromEntries(attrs.map((a) => [a, row[a]])) : { ...row });
const mockIn = (v, x) => (Array.isArray(v) ? v.includes(x) : v === x);
const mockClone = (v) => JSON.parse(JSON.stringify(v));
const mockStoreRow = (s, attributes) => (s ? {
    ...mockClone(mockPick(s, attributes)),
    async update(f) { Object.assign(s, mockClone(f)); Object.assign(this, f); },
} : null);
jest.mock('../models/WaStore', () => ({
    findByPk: async (id, { attributes } = {}) => mockStoreRow(mockDb.stores.find((x) => x.id === id), attributes),
    findOne: async ({ where, attributes }) => mockStoreRow(mockDb.stores.find((x) => x.id === where.id && x.userId === where.userId), attributes),
}));
jest.mock('../models/WaProduct', () => ({
    findAll: async ({ where, attributes }) => mockDb.products.filter((p) => p.storeId === where.storeId).map((p) => mockClone(mockPick(p, attributes))),
    update: async (f, { where }) => {
        mockDb.products.filter((p) => p.storeId === where.storeId && mockIn(where.id, p.id)).forEach((p) => Object.assign(p, mockClone(f)));
    },
}));
jest.mock('../models/WaCategory', () => ({
    findAll: async ({ where }) => mockDb.categories.filter((c) => c.storeId === where.storeId).map(mockClone),
    create: async (row) => { const r = { id: `new-${++mockSeq}`, ...mockClone(row) }; mockDb.categories.push(r); return r; },
    bulkCreate: async (rows) => { rows.forEach((r) => mockDb.categories.push(mockClone(r))); },
    destroy: async ({ where }) => { mockDb.categories = mockDb.categories.filter((c) => !(c.storeId === where.storeId && mockIn(where.id, c.id))); },
    update: async (f, { where }) => {
        mockDb.categories.filter((c) => mockIn(where.id, c.id) && (!where.storeId || c.storeId === where.storeId)).forEach((c) => Object.assign(c, mockClone(f)));
    },
}));

const { syncStore, buildCategoryIndex, projectStoreCategories } = require('../services/storeCategories');
const edits = require('../services/storeCategoryEdits');

const S = 's1';
const U = 'u1';

const freshStore = () => ({
    id: S, userId: U, name: 'Bee', slug: 'bee', categoryIdsSyncedAt: null,
    categories: ['Honey', 'Jam'],
    categoryImages: { Honey: '/h.png' },
    hiddenCategories: [],
    categoryDetails: { Honey: { description: 'Sweet', metaTitle: '', metaDesc: '' } },
    subcategories: { Honey: [{ name: 'Raw', image: '', description: '', metaTitle: '', metaDesc: '' }] },
    featuredCategories: ['Honey', 'Jam'],
    homepageCollections: ['Honey'],
    collectionProducts: { Honey: ['p1'] },
    megaMenu: [
        { label: 'Honey', linkType: 'category', link: '/?cat=Honey', children: [
            { label: 'Raw', linkType: 'category', link: '/?cat=Honey&sub=Raw' },
            { label: 'Our raw honey', linkType: 'category', link: '/?cat=Honey&sub=Raw' },
        ] },
        { label: 'Shop jams', linkType: 'category', link: '/?cat=Jam' },
        { label: 'About', linkType: 'url', link: '/pages/about' },
    ],
});

const row = (name, parentName) => {
    const parent = parentName ? mockDb.categories.find((c) => c.name === parentName && !c.parentId) : null;
    return mockDb.categories.find((c) => c.name === name && (parent ? c.parentId === parent.id : !c.parentId));
};
const store = () => mockDb.stores[0];
const product = (id) => mockDb.products.find((p) => p.id === id);

/** What the name-based sync would still change (should be nothing after an edit). */
const leftForSync = async () => {
    const r = await syncStore(S, { apply: false });
    return { create: r.create, update: r.update, delete: r.delete, relink: r.relinkProducts, renamed: r.renamedOnProducts };
};
const NOTHING = { create: 0, update: 0, delete: 0, relink: 0, renamed: 0 };

beforeEach(async () => {
    mockSeq = 0;
    mockDb.stores = [freshStore()];
    mockDb.products = [
        { id: 'p1', storeId: S, category: 'Honey', subCategories: ['Raw'], categoryId: null, subCategoryIds: [] },
        { id: 'p2', storeId: S, category: 'honey', subCategories: [], categoryId: null, subCategoryIds: [] },
        { id: 'p3', storeId: S, category: 'Jam', subCategories: [], categoryId: null, subCategoryIds: [] },
    ];
    mockDb.categories = [];
    await syncStore(S, { apply: true, force: true }); // the conversion command
});

describe('rename', () => {
    test('keeps id and slug, remembers the old name, and rewrites every saved name', async () => {
        const honey = row('Honey');
        const res = await edits.updateCategory(S, U, honey.id, { name: '  Pure   Honey ' });

        const renamed = mockDb.categories.find((c) => c.id === honey.id);
        expect(renamed).toMatchObject({ name: 'Pure Honey', slug: 'honey', aliases: ['Honey'] });

        expect(store().categories).toEqual(['Pure Honey', 'Jam']);
        expect(store().categoryImages).toEqual({ 'Pure Honey': '/h.png' });
        expect(store().categoryDetails).toEqual({ 'Pure Honey': { description: 'Sweet', metaTitle: '', metaDesc: '' } });
        expect(Object.keys(store().subcategories)).toEqual(['Pure Honey']);
        expect(store().featuredCategories).toEqual(['Pure Honey', 'Jam']);
        expect(store().homepageCollections).toEqual(['Pure Honey']);
        expect(store().collectionProducts).toEqual({ 'Pure Honey': ['p1'] });

        const [menuHoney, menuJam, about] = store().megaMenu;
        expect(menuHoney).toMatchObject({ label: 'Pure Honey', link: '/?cat=Pure Honey' });
        expect(menuHoney.children[0]).toMatchObject({ label: 'Raw', link: '/?cat=Pure Honey&sub=Raw' });
        expect(menuHoney.children[1]).toMatchObject({ label: 'Our raw honey', link: '/?cat=Pure Honey&sub=Raw' }); // own label kept
        expect(menuJam).toMatchObject({ label: 'Shop jams', link: '/?cat=Jam' });
        expect(about).toEqual({ label: 'About', linkType: 'url', link: '/pages/about' });

        expect(product('p1')).toMatchObject({ category: 'Pure Honey', subCategories: ['Raw'], categoryId: honey.id });
        expect(product('p2')).toMatchObject({ category: 'Pure Honey', categoryId: honey.id });

        expect(res.tree.map((n) => n.name)).toEqual(['Pure Honey', 'Jam']);
        expect(res.counts[honey.id]).toBe(2);
        expect(res.store.categories).toEqual(['Pure Honey', 'Jam']);
        expect(await leftForSync()).toEqual(NOTHING);
    });

    test('renaming a subcategory updates products and menu links under it', async () => {
        const raw = row('Raw', 'Honey');
        await edits.updateCategory(S, U, raw.id, { name: 'Raw & Unfiltered' });
        expect(mockDb.categories.find((c) => c.id === raw.id)).toMatchObject({ slug: 'raw', aliases: ['Raw'] });
        expect(store().subcategories.Honey[0].name).toBe('Raw & Unfiltered');
        expect(product('p1').subCategories).toEqual(['Raw & Unfiltered']);
        expect(store().megaMenu[0].children[0]).toMatchObject({ label: 'Raw & Unfiltered', link: '/?cat=Honey&sub=Raw & Unfiltered' });
        expect(await leftForSync()).toEqual(NOTHING);
    });

    test('old names, the slug and other spellings still find the category', async () => {
        const honey = row('Honey');
        await edits.updateCategory(S, U, honey.id, { name: 'Pure Honey' });
        await edits.updateCategory(S, U, honey.id, { name: 'Wild Honey' });
        const idx = buildCategoryIndex(mockDb.categories);
        for (const n of ['Wild Honey', 'wild honey', 'honey', 'Honey', 'Pure Honey', 'PURE HONEY']) expect(idx.find(n)?.id).toBe(honey.id);
        expect(mockDb.categories.find((c) => c.id === honey.id).aliases).toEqual(['Pure Honey', 'Honey']);
        // The storefront store data still lists the current name only
        expect(projectStoreCategories({}, idx).categoryTree[0]).toMatchObject({ name: 'Wild Honey', slug: 'honey', aliases: ['Pure Honey', 'Honey'] });
    });

    test('changing only the letter case is a rename too; details-only edits keep the name', async () => {
        const jam = row('Jam');
        await edits.updateCategory(S, U, jam.id, { description: 'Fruit', metaTitle: 'Jams' });
        expect(mockDb.categories.find((c) => c.id === jam.id)).toMatchObject({ name: 'Jam', description: 'Fruit', metaTitle: 'Jams' });
        expect(mockDb.categories.find((c) => c.id === jam.id).aliases || []).toEqual([]);
        await edits.updateCategory(S, U, jam.id, { name: 'JAM' });
        expect(store().categories).toEqual(['Honey', 'JAM']);
        expect(product('p3').category).toBe('JAM');
        expect(await leftForSync()).toEqual(NOTHING);
    });

    test('a name another category has is refused; a name it used to have moves over', async () => {
        const honey = row('Honey');
        const jam = row('Jam');
        await expect(edits.updateCategory(S, U, jam.id, { name: ' honey ' })).rejects.toMatchObject({ status: 409, code: 'name_taken' });
        await edits.updateCategory(S, U, honey.id, { name: 'Pure Honey' });
        await edits.updateCategory(S, U, jam.id, { name: 'Honey' }); // "Honey" was Pure Honey's old name
        expect(mockDb.categories.find((c) => c.id === honey.id).aliases).toEqual([]);
        expect(buildCategoryIndex(mockDb.categories).find('Honey').id).toBe(jam.id);
    });

    test('a product form opened before the rename saves the old name: it stays in the renamed category', async () => {
        const honey = row('Honey');
        await edits.updateCategory(S, U, honey.id, { name: 'Pure Honey' });
        mockDb.products.push({ id: 'p4', storeId: S, category: 'Honey', subCategories: ['Raw'], categoryId: null, subCategoryIds: [] });
        const r = await syncStore(S, { apply: true });
        expect(r.renamedOnProducts).toBe(1);
        expect(r.create).toBe(0);
        expect(product('p4')).toMatchObject({ category: 'Pure Honey', categoryId: honey.id });
        expect(await leftForSync()).toEqual(NOTHING);
    });
});

describe('add, hide, reorder, delete', () => {
    test('add a category and a subcategory', async () => {
        const res = await edits.createCategory(S, U, { name: 'Ghee', image: '/g.png' });
        expect(mockDb.categories.find((c) => c.id === res.id)).toMatchObject({ name: 'Ghee', slug: 'ghee', position: 2, parentId: null });
        const honey = row('Honey');
        await edits.createCategory(S, U, { name: 'Creamed', parentId: honey.id, hidden: true });
        expect(row('Creamed', 'Honey')).toMatchObject({ slug: 'creamed', position: 1, hidden: false });
        expect(store().categories).toEqual(['Honey', 'Jam', 'Ghee']);
        expect(store().subcategories.Honey.map((x) => x.name)).toEqual(['Raw', 'Creamed']);
        await expect(edits.createCategory(S, U, { name: 'raw', parentId: honey.id })).rejects.toMatchObject({ status: 409 });
        await expect(edits.createCategory(S, U, { name: 'X', parentId: row('Raw', 'Honey').id })).rejects.toMatchObject({ status: 404 });
        expect(await leftForSync()).toEqual(NOTHING);
    });

    test('hide and reorder', async () => {
        const honey = row('Honey');
        const jam = row('Jam');
        await edits.updateCategory(S, U, jam.id, { hidden: true });
        expect(store().hiddenCategories).toEqual(['Jam']);
        await edits.reorderCategories(S, U, { ids: [jam.id, honey.id] });
        expect(store().categories).toEqual(['Jam', 'Honey']);
        await expect(edits.reorderCategories(S, U, { ids: [jam.id] })).rejects.toMatchObject({ status: 409, code: 'stale_order' });
        expect(await leftForSync()).toEqual(NOTHING);
    });

    test('deleting a category removes its subcategories; its products become Uncategorized', async () => {
        const honey = row('Honey');
        await edits.deleteCategory(S, U, honey.id);
        expect(mockDb.categories.map((c) => c.name)).toEqual(['Jam']);
        expect(product('p1')).toMatchObject({ category: null, categoryId: null, subCategories: [], subCategoryIds: [] });
        expect(product('p2')).toMatchObject({ category: null, categoryId: null });
        expect(product('p3')).toMatchObject({ category: 'Jam' });
        expect(store().categories).toEqual(['Jam']);
        expect(store().subcategories).toEqual({});
        expect(store().featuredCategories).toEqual(['Jam']);
        expect(store().homepageCollections).toEqual([]);
        expect(store().collectionProducts).toEqual({});
        expect(await leftForSync()).toEqual(NOTHING); // it does not come back from the products
    });

    test('deleting a subcategory keeps its products in the category', async () => {
        await edits.deleteCategory(S, U, row('Raw', 'Honey').id);
        expect(product('p1')).toMatchObject({ category: 'Honey', subCategories: [], subCategoryIds: [] });
        expect(store().subcategories).toEqual({});
        expect(await leftForSync()).toEqual(NOTHING);
    });
});

describe('access and input', () => {
    test('another person\'s store is not found; a store not converted is refused', async () => {
        await expect(edits.updateCategory(S, 'someone-else', row('Honey').id, { name: 'X' })).rejects.toMatchObject({ status: 404 });
        await expect(edits.readCategories(S, 'someone-else')).rejects.toMatchObject({ status: 404 });
        store().categoryIdsSyncedAt = null;
        await expect(edits.createCategory(S, U, { name: 'X' })).rejects.toMatchObject({ status: 409, code: 'not_converted' });
        expect(await edits.readCategories(S, U)).toEqual({ converted: false });
    });

    test('unknown category, empty or long names, and bad fields are refused', async () => {
        await expect(edits.updateCategory(S, U, 'nope', { name: 'X' })).rejects.toMatchObject({ status: 404 });
        await expect(edits.createCategory(S, U, { name: '   ' })).rejects.toMatchObject({ status: 400 });
        await expect(edits.createCategory(S, U, { name: 'x'.repeat(101) })).rejects.toMatchObject({ status: 400 });
        await expect(edits.createCategory(S, U, { name: 'X', image: 5 })).rejects.toMatchObject({ status: 400 });
        await expect(edits.createCategory(S, U, { name: 'X', metaTitle: 'x'.repeat(256) })).rejects.toMatchObject({ status: 400 });
    });

    test('readCategories gives the tree with product counts', async () => {
        const res = await edits.readCategories(S, U);
        expect(res.converted).toBe(true);
        expect(res.tree.map((n) => [n.name, n.slug, n.children.map((c) => c.name)])).toEqual([['Honey', 'honey', ['Raw']], ['Jam', 'jam', []]]);
        expect(res.counts[row('Honey').id]).toBe(2);
        expect(res.counts[row('Raw', 'Honey').id]).toBe(1);
    });
});
