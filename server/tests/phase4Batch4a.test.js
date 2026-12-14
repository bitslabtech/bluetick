/**
 * Database plan, Phase 4.4a: smaller storefront endpoints (routes/storefrontPublic.js).
 * They must apply the same rules the storefront pages apply in the browser today.
 * (Old vs new GET /public/:slug and /public/domain/:domain were also compared on a real
 * Postgres with the cache off and on: identical replies; cache hits run no SQL.)
 */
const express = require('express');
const request = require('supertest');

const mockStore = {
    store: {
        name: 'Shop', categories: ['Tea', 'Honey', 'Empty'], homepageCollections: ['Honey', 'Tea', 'Nothing'],
        termsConditions: '<p>Terms</p>', privacyPolicy: '<p> </p>', aboutUs: 'About', returnPolicy: null,
        customPages: [{ slug: 'faq', title: 'FAQ', content: '<p>Q</p>' }],
        shoppableVideos: [{ url: 'v.mp4', productId: 'eeeeeeee-5555-0000-0000-000000000005' }, { url: 'w.mp4', productId: 'gone' }, { url: 'x.mp4' }],
    },
    products: [
        { id: 'aaaaaaaa-1111-0000-0000-000000000001', name: 'Comb Honey', category: 'Honey', price: '500', createdAt: '2026-12-10', description: 'x' },
        { id: 'bbbbbbbb-2222-0000-0000-000000000002', name: 'Herbal Tea', category: 'Tea', price: '150', createdAt: '2026-12-09', subCategories: '["Leaf"]', description: 'x' },
        { id: 'cccccccc-3333-0000-0000-000000000003', name: 'Tea Bags', category: 'Tea', price: '60', createdAt: '2026-12-08', subCategories: 'Dust, Bag', description: 'x' },
        { id: 'dddddddd-4444-0000-0000-000000000004', name: 'Mug', category: null, price: '50', createdAt: '2026-12-07', description: 'A big mug for GREEN tea' },
        { id: 'eeeeeeee-5555-0000-0000-000000000005', name: 'Raw Honey', category: 'Honey', price: '300', createdAt: '2026-12-06', description: 'x', imageUrls: ['honey.jpg'] },
        { id: 'ffffffff-6666-0000-0000-000000000006', imageUrls: ['green.jpg', 'green2.jpg'], name: 'Green Tea', slug: 'green-tea', category: 'Tea', price: '120', createdAt: '2026-12-05', subCategories: ['Leaf'], description: 'x' },
        { id: '99999999-7777-0000-0000-000000000007', name: 'Chai', category: 'Masala', price: '90', createdAt: '2026-12-04', description: 'x' },
    ],
    trendingProducts: [{ id: 't1', name: 'Trend' }],
};
let mockMode = 'ok';
jest.mock('../services/storefrontCache', () => {
    class StorefrontError extends Error { constructor(status, message) { super(message); this.status = status; } }
    return {
        StorefrontError,
        getStorefront: async ({ slug, domain }) => {
            if (domain && domain !== 'shop.example.in') throw new StorefrontError(404, 'Store not found or inactive');
            if (mockMode === '404' || slug === 'missing') throw new StorefrontError(404, 'Store not found or inactive');
            if (mockMode === '403') throw new StorefrontError(403, 'This store is currently unavailable.');
            return mockStore;
        },
    };
});

const app = express();
app.use('/api/wastore/public', require('../routes/storefrontPublic'));
const get = (u) => request(app).get(`/api/wastore/public/shop${u}`);
const names = (list) => list.map((p) => p.name);

beforeEach(() => { mockMode = 'ok'; });

test('header: no page texts, which pages have text, the category list, re-check caching', async () => {
    const r = await get('/header');
    expect(r.status).toBe(200);
    expect(r.headers['cache-control']).toBe('no-cache');
    expect(r.body.store.termsConditions).toBeUndefined();
    expect(r.body.store.aboutUs).toBeUndefined();
    expect(r.body.hasPage).toEqual({ termsConditions: true, privacyPolicy: false, returnPolicy: false, shippingPolicy: false, aboutUs: true });
    expect(r.body.store.customPages).toEqual([{ slug: 'faq', title: 'FAQ' }]);
    expect(r.body.categories).toEqual(['Tea', 'Honey', 'Empty', 'Masala']);
    expect(mockStore.store.termsConditions).toBe('<p>Terms</p>'); // the shared data is not changed
});

test('products: newest first, paged, with the total', async () => {
    const r = await get('/products?limit=3&page=2');
    expect(names(r.body.products)).toEqual(['Mug', 'Raw Honey', 'Green Tea']);
    expect(r.body).toMatchObject({ total: 7, page: 2, limit: 3 });
});

test('products: sorts the pages offer', async () => {
    expect(names((await get('/products?sort=price-asc&limit=3')).body.products)).toEqual(['Mug', 'Tea Bags', 'Chai']);
    expect(names((await get('/products?sort=price_desc&limit=2')).body.products)).toEqual(['Comb Honey', 'Raw Honey']);
    expect(names((await get('/products?sort=oldest&limit=2')).body.products)).toEqual(['Chai', 'Green Tea']);
    expect(names((await get('/products?sort=name_asc&limit=2')).body.products)).toEqual(['Chai', 'Comb Honey']);
});

test('products: category and sub-category (list, JSON text, comma text)', async () => {
    expect(names((await get('/products?category=Tea&sub=Leaf')).body.products)).toEqual(['Herbal Tea', 'Green Tea']);
    expect(names((await get('/products?category=Tea&sub=Bag')).body.products)).toEqual(['Tea Bags']);
});

test('products: at most 48 per page', async () => {
    expect((await get('/products?limit=500')).body.limit).toBe(48);
});

test('product: by slug, by short id, by full id; suggestions from the same category', async () => {
    const a = await get('/product/green-tea');
    expect(a.body.product.name).toBe('Green Tea');
    expect(names(a.body.suggestions)).toEqual(['Herbal Tea', 'Tea Bags']);
    expect((await get('/product/raw-honey--eeeeeeee')).body.product.name).toBe('Raw Honey');
    expect((await get('/product/eeeeeeee-5555-0000-0000-000000000005')).body.product.name).toBe('Raw Honey');
    expect((await get('/product/nothing--12345678')).status).toBe(404);
    expect((await get('/product/mug--dddddddd')).body.suggestions).toEqual([]); // no category
});

test('home: trending and the chosen collections, empty ones left out', async () => {
    const r = await get('/home');
    expect(r.body.trendingProducts).toEqual([{ id: 't1', name: 'Trend' }]);
    expect(r.body.collections.map((c) => [c.name, c.total, c.products.length])).toEqual([['Honey', 2, 2], ['Tea', 3, 3]]);
});

test('search: name or description, any case; empty query = nothing', async () => {
    expect(names((await get('/search?q=green')).body.products)).toEqual(['Mug', 'Green Tea']);
    expect((await get('/search?q=%20')).body).toEqual({ products: [], total: 0 });
});

test('page: a policy, a custom page, 404 otherwise', async () => {
    expect((await get('/page/terms-and-conditions')).body).toEqual({ key: 'terms-and-conditions', title: 'Terms & Conditions', content: '<p>Terms</p>' });
    expect((await get('/page/return-policy')).body).toEqual({ key: 'return-policy', title: 'Return & Refund Policy', content: '' });
    expect((await get('/page/faq')).body).toEqual({ key: 'faq', title: 'FAQ', content: '<p>Q</p>' });
    expect((await get('/page/nope')).status).toBe(404);
});

test('a missing or unavailable store answers like GET /public/:slug', async () => {
    mockMode = '404';
    expect((await get('/header')).status).toBe(404);
    mockMode = '403';
    const r = await get('/products');
    expect(r.status).toBe(403);
    expect(r.body.error).toBe('This store is currently unavailable.');
});

test('header (Phase 4.4b): products per category and the first picture of each', async () => {
    const r = await get('/header');
    expect(r.body.categoryCounts).toEqual({ Honey: 2, Tea: 3, Masala: 1 });
    expect(r.body.categoryCovers).toEqual({ Honey: 'honey.jpg', Tea: 'green.jpg' });
});

test('header by custom domain (Phase 4.4b), for the custom-domain check', async () => {
    const r = await request(app).get('/api/wastore/public/domain/shop.example.in/header');
    expect(r.status).toBe(200);
    expect(r.body.store.name).toBe('Shop');
    expect(r.body.store.termsConditions).toBeUndefined();
    expect((await request(app).get('/api/wastore/public/domain/other.in/header')).status).toBe(404);
});

test('search: limit (the header asks for 6), at most 20', async () => {
    expect((await get('/search?q=a&limit=2')).body.products).toHaveLength(2);
    expect((await get('/search?q=a&limit=99')).body.products.length).toBeLessThanOrEqual(20);
});

test('products all=1 (Phase 4.4b): every match on one page', async () => {
    const r = await get('/products?all=1&limit=2');
    expect(r.body.products).toHaveLength(7);
    expect(r.body).toMatchObject({ total: 7, page: 1 });
});

test('products in a category: sub-category counts and total over the whole category', async () => {
    const r = await get('/products?category=Tea&sub=Leaf&all=1');
    expect(names(r.body.products)).toEqual(['Herbal Tea', 'Green Tea']);
    expect(r.body.total).toBe(2);
    expect(r.body.categoryTotal).toBe(3);
    expect(r.body.subCounts).toEqual({ Leaf: 2, Dust: 1, Bag: 1 });
    expect((await get('/products')).body.subCounts).toBeUndefined();
});

test('home: products the shoppable videos link to, by id (missing ones left out)', async () => {
    const r = await get('/home');
    expect(Object.keys(r.body.videoProducts)).toEqual(['eeeeeeee-5555-0000-0000-000000000005']);
    expect(r.body.videoProducts['eeeeeeee-5555-0000-0000-000000000005'].name).toBe('Raw Honey');
});
