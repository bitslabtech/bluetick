/**
 * Server-side SEO tags for category and product pages: converted stores take the category
 * from its id (current name, details, slug or old spelling in the URL); other stores keep the
 * name rules. Models are stubbed; no database.
 */
let mockRows = [];
let mockProduct = null;
jest.mock('../config/database', () => ({ sequelize: { where: () => ({}), cast: () => ({}), col: () => ({}) } }));
jest.mock('../models/User', () => ({ findByPk: async () => ({ plan: 'Pro', planStatus: 'Active' }) }));
jest.mock('../models/Plan', () => ({ findOne: async () => ({ allowWaStore: true }) }));
jest.mock('../models/WaProduct', () => ({
    findOne: async ({ where }) => (where.category ? (where.category === 'Honey' ? { id: 'x' } : null) : mockProduct),
    findAll: async () => [],
    count: async () => 0,
}));
jest.mock('../models/WaCategory', () => ({ findAll: async () => mockRows }));

const { buildStorePageSeo } = require('../utils/storeSeoMeta');

const store = (extra = {}) => ({
    id: 's1', slug: 'bee', name: 'Bee', isActive: true, userId: 'u1', seoConfig: {},
    categories: ['Honey'], categoryDetails: { Honey: { metaTitle: 'Old title' } }, ...extra,
});
const ROWS = [{ id: 'c1', storeId: 's1', parentId: null, name: 'Pure Honey', slug: 'honey', metaTitle: 'Honey from the hills', description: 'Raw honey', position: 0 }];

beforeEach(() => { mockRows = ROWS; mockProduct = null; });

test('converted store: category page found by current name, slug or old spelling; tags from its row', async () => {
    const converted = store({ categoryIdsSyncedAt: new Date() });
    for (const path of ['/category/Pure%20Honey', '/category/honey', '/category/PURE%20HONEY']) {
        const page = await buildStorePageSeo(converted, path, { viaPlatform: true });
        expect(page.status).toBe(200);
        expect(page.title).toBe('Honey from the hills');
        expect(page.description).toBe('Raw honey');
        expect(page.canonical).toBe('https://onedash.cloud/store/bee/category/Pure%20Honey');
    }
    expect((await buildStorePageSeo(converted, '/category/Jam', { viaPlatform: true })).status).toBe(404);
});

test('store not converted: same name rules as before', async () => {
    const page = await buildStorePageSeo(store(), '/category/Honey', { viaPlatform: true });
    expect(page.title).toBe('Old title');
    expect(page.canonical).toBe('https://onedash.cloud/store/bee/category/Honey');
    expect((await buildStorePageSeo(store(), '/category/honey', { viaPlatform: true })).status).toBe(404);
});

test('product page breadcrumb uses the category name from the product\'s id', async () => {
    mockProduct = { id: 'aaaaaaaa-0000-4000-8000-000000000000', name: 'Jar', slug: 'jar', price: 10, inStock: true, category: 'Honey', categoryId: 'c1' };
    const page = await buildStorePageSeo(store({ categoryIdsSyncedAt: new Date() }), '/product/jar', { viaPlatform: true });
    const crumbs = page.jsonLd.find((j) => j['@type'] === 'BreadcrumbList').itemListElement;
    expect(crumbs[1]).toMatchObject({ name: 'Pure Honey', item: 'https://onedash.cloud/store/bee/category/Pure%20Honey' });
    expect(page.jsonLd.find((j) => j['@type'] === 'Product').category).toBe('Pure Honey');
});
