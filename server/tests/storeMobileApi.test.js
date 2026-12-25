/**
 * Store API for the mobile app:
 *  B1 — custom team members without menu_wastore can't use any owner store route (the unread
 *       count answers zeros, since the web sidebar polls it for everyone); public routes stay open.
 *  B3 — GET /:storeId/products keeps the bare array without params and pages with them.
 * No database: models are stubbed.
 */
const express = require('express');
const request = require('supertest');
const { canUseStore } = require('../middleware/storeAccess');

let mockUser = null;
jest.mock('../middleware/auth', () => (req, res, next) => { req.user = { ...mockUser }; next(); });
// Every other model is a do-nothing stub: any method resolves to null.
jest.mock('../config/database', () => {
    const stub = () => new Proxy(function () {}, { get: (t, k) => (k === 'then' ? undefined : stub()), apply: () => stub() });
    return { sequelize: { define: () => stub(), transaction: async (fn) => fn({}), fn: stub(), col: stub(), literal: stub() } };
});

const STORE = '11111111-1111-4111-8111-111111111111';
// Products link to their category by id (the name columns are gone); replies add the name back.
const mockCategories = [{ id: 'cat-shoes', storeId: STORE, parentId: null, name: 'Shoes', slug: 'shoes', position: 0 }];
const mockProducts = Array.from({ length: 5 }, (_, i) => {
    const p = { id: `p${i}`, storeId: STORE, name: `Item ${i}`, categoryId: i < 2 ? 'cat-shoes' : null };
    return { ...p, toJSON: () => ({ ...p }) };
});
const mockQueries = [];
jest.mock('../models/WaStore', () => ({
    hasMany: () => {}, belongsTo: () => {}, hasOne: () => {},
    findOne: async ({ where }) => (where.id === STORE && where.userId === 'owner-1' ? { id: STORE, userId: 'owner-1', categoryIdsSyncedAt: new Date() } : null),
    findAll: async () => [],
}));
jest.mock('../models/WaCategory', () => ({
    hasMany: () => {}, belongsTo: () => {}, hasOne: () => {},
    findAll: async () => mockCategories,
}));
jest.mock('../models/WaProduct', () => ({
    hasMany: () => {}, belongsTo: () => {}, hasOne: () => {},
    findAll: async () => mockProducts,
    findAndCountAll: async (opts) => {
        mockQueries.push(opts);
        const rows = mockProducts.slice(opts.offset, opts.offset + opts.limit);
        return { rows, count: mockProducts.length };
    },
}));

const app = express();
app.use(express.json());
app.use('/api/wastore', require('../routes/wastore'));

const owner = { id: 'owner-1' };
const admin = { id: 'owner-1', parentUserId: 'owner-1', teamRole: 'admin', teamPermissions: [] };
const allowed = { id: 'owner-1', parentUserId: 'owner-1', teamRole: 'custom', teamPermissions: ['menu_wastore'] };
const blocked = { id: 'owner-1', parentUserId: 'owner-1', teamRole: 'custom', teamPermissions: ['menu_chats'] };

beforeEach(() => { mockQueries.length = 0; });

test('canUseStore follows the web sidebar rule', () => {
    expect(canUseStore(owner)).toBe(true);
    expect(canUseStore(admin)).toBe(true);
    expect(canUseStore(allowed)).toBe(true);
    expect(canUseStore(blocked)).toBe(false);
    expect(canUseStore({ ...blocked, teamPermissions: '["menu_wastore"]' })).toBe(true); // JSON as string
    expect(canUseStore({ ...blocked, isAdmin: true })).toBe(true);
    expect(canUseStore(null)).toBe(false);
});

test('B1: a member without store access is refused on owner routes', async () => {
    mockUser = blocked;
    for (const [method, path] of [
        ['get', '/api/wastore'],
        ['get', `/api/wastore/${STORE}/products`],
        ['get', `/api/wastore/${STORE}/orders`],
        ['patch', `/api/wastore/${STORE}/orders/bulk-status`],
        ['put', `/api/wastore/${STORE}`],
        ['post', `/api/wastore/${STORE}/orders/pos`],
    ]) {
        const res = await request(app)[method](path).send({});
        expect([method, path, res.status, res.body.code]).toEqual([method, path, 403, 'no_store_access']);
    }
});

test('B1: the unread count answers zeros instead of 403', async () => {
    mockUser = blocked;
    const res = await request(app).get('/api/wastore/unread-count');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ orders: 0, customers: 0, abandonedCarts: 0, total: 0 });
});

test('B1: owners, admins and permitted members get through', async () => {
    for (const u of [owner, admin, allowed]) {
        mockUser = u;
        expect((await request(app).get(`/api/wastore/${STORE}/products`)).status).toBe(200);
    }
});

test('B3: no params keeps the bare array the web expects', async () => {
    mockUser = owner;
    const res = await request(app).get(`/api/wastore/${STORE}/products`);
    expect(Array.isArray(res.body)).toBe(true);
    expect(res.body).toHaveLength(5);
    expect(res.body[0].category).toBe('Shoes'); // name from the category row
    expect(mockQueries).toHaveLength(0);
});

test('B3: page, limit, search and category return one page', async () => {
    mockUser = owner;
    const res = await request(app).get(`/api/wastore/${STORE}/products?page=2&limit=2&search=it_m&category=Shoes`);
    expect(res.body).toMatchObject({ total: 5, page: 2, totalPages: 3, limit: 2 });
    expect(res.body.products.map((p) => p.id)).toEqual(['p2', 'p3']);
    const q = mockQueries[0];
    expect(q.offset).toBe(2);
    expect(q.where.storeId).toBe(STORE);
    expect(q.where.categoryId).toBe('cat-shoes'); // the category name resolves to its row's id
    const ors = Object.getOwnPropertySymbols(q.where).map((s) => q.where[s])[0];
    expect(ors[0].name).toEqual({ [Object.getOwnPropertySymbols(ors[0].name)[0]]: '%it\\_m%' }); // LIKE wildcards escaped
});

test('B3: search also matches products in a category whose name contains the text', async () => {
    mockUser = owner;
    await request(app).get(`/api/wastore/${STORE}/products?search=sho`);
    const ors = Object.getOwnPropertySymbols(mockQueries[0].where).map((s) => mockQueries[0].where[s])[0];
    expect(ors).toHaveLength(2);
    expect(Object.getOwnPropertySymbols(ors[1].categoryId).map((s) => ors[1].categoryId[s])[0]).toEqual(['cat-shoes']);
});

test('B3: an unknown category returns an empty page without querying', async () => {
    mockUser = owner;
    const res = await request(app).get(`/api/wastore/${STORE}/products?category=Hats`);
    expect(res.body).toEqual({ products: [], total: 0, page: 1, totalPages: 0, limit: 50 });
    expect(mockQueries).toHaveLength(0);
});

test('B3: limit is capped and Uncategorized matches empty categories', async () => {
    mockUser = owner;
    await request(app).get(`/api/wastore/${STORE}/products?limit=5000&category=Uncategorized`);
    const q = mockQueries[0];
    expect(q.limit).toBe(200);
    expect(q.where.categoryId).toBeNull();
});
