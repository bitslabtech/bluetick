/**
 * Routes for editing categories by id: owner sign-in required, ids checked before anything is
 * read, edit errors become their status and message, and paths that aren't a store id are left
 * to the main store router. The edit service is stubbed; no database.
 */
const express = require('express');
const request = require('supertest');

jest.mock('../middleware/auth', () => (req, res, next) => {
    if (!req.headers.authorization) return res.status(401).json({ error: 'No token' });
    req.user = { id: 'owner-1' };
    next();
});
const mockCalls = [];
jest.mock('../services/storeCategoryEdits', () => {
    class CategoryEditError extends Error { constructor(status, message, code) { super(message); this.status = status; this.code = code; } }
    const record = (name) => async (...args) => { mockCalls.push([name, ...args]); return { ok: name }; };
    return {
        CategoryEditError,
        readCategories: record('read'),
        createCategory: record('create'),
        reorderCategories: record('reorder'),
        deleteCategory: record('delete'),
        updateCategory: async (...args) => {
            mockCalls.push(['update', ...args]);
            if (args[3].name === 'taken') throw new CategoryEditError(409, '"Jam" already exists', 'name_taken');
            if (args[3].name === 'boom') throw new Error('db down');
            return { ok: 'update' };
        },
    };
});

const STORE = '11111111-1111-4111-8111-111111111111';
const CAT = '22222222-2222-4222-8222-222222222222';

const app = express();
app.use(express.json());
app.use('/api/wastore/:storeId/categories', require('../routes/wastoreCategories'));
app.use('/api/wastore', (req, res) => res.status(299).json({ mainRouter: req.originalUrl }));

beforeEach(() => { mockCalls.length = 0; });
const auth = { Authorization: 'Bearer x' };

test('owner calls reach the service with the signed-in user', async () => {
    expect((await request(app).get(`/api/wastore/${STORE}/categories`).set(auth)).body).toEqual({ ok: 'read' });
    await request(app).post(`/api/wastore/${STORE}/categories`).set(auth).send({ name: 'Ghee', parentId: CAT });
    await request(app).patch(`/api/wastore/${STORE}/categories/${CAT}`).set(auth).send({ name: 'Pure Honey' });
    await request(app).put(`/api/wastore/${STORE}/categories/order`).set(auth).send({ ids: [CAT] });
    await request(app).delete(`/api/wastore/${STORE}/categories/${CAT}`).set(auth);
    expect(mockCalls).toEqual([
        ['read', STORE, 'owner-1'],
        ['create', STORE, 'owner-1', { name: 'Ghee', parentId: CAT }],
        ['update', STORE, 'owner-1', CAT, { name: 'Pure Honey' }],
        ['reorder', STORE, 'owner-1', { ids: [CAT] }],
        ['delete', STORE, 'owner-1', CAT],
    ]);
});

test('sign-in required; bad ids are refused before the service runs', async () => {
    expect((await request(app).get(`/api/wastore/${STORE}/categories`)).status).toBe(401);
    expect((await request(app).patch(`/api/wastore/${STORE}/categories/not-an-id`).set(auth).send({})).status).toBe(404);
    expect((await request(app).post(`/api/wastore/${STORE}/categories`).set(auth).send({ name: 'X', parentId: 'x' })).status).toBe(404);
    expect(mockCalls).toEqual([]);
});

test('a path that is not a store id goes on to the main store router', async () => {
    const res = await request(app).get('/api/wastore/public/categories');
    expect(res.status).toBe(299);
    expect(res.body.mainRouter).toBe('/api/wastore/public/categories');
});

test('edit errors keep their status and message; other errors are a plain 500', async () => {
    const taken = await request(app).patch(`/api/wastore/${STORE}/categories/${CAT}`).set(auth).send({ name: 'taken' });
    expect(taken.status).toBe(409);
    expect(taken.body).toEqual({ error: '"Jam" already exists', code: 'name_taken' });
    const spy = jest.spyOn(console, 'error').mockImplementation(() => {});
    const boom = await request(app).patch(`/api/wastore/${STORE}/categories/${CAT}`).set(auth).send({ name: 'boom' });
    expect(boom.status).toBe(500);
    expect(boom.body).toEqual({ error: 'Could not save categories' });
    spy.mockRestore();
});
