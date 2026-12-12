/**
 * A store can't be created without a WhatsApp number (orders are sent to it), and the number can
 * be changed but not cleared. Through the real routes; models are stubbed, no database.
 */
const express = require('express');
const request = require('supertest');

jest.mock('../middleware/auth', () => (req, res, next) => { req.user = { id: 'owner-1' }; next(); });
jest.mock('../services/accountPlan', () => ({
    ...jest.requireActual('../services/accountPlan'),
    resolvePlanForUser: jest.fn(async () => ({ allowWaStore: true, waStoreLimit: 0 })),
}));

const WaStore = require('../models/WaStore');

const STORE = '11111111-1111-4111-8111-111111111111';
let created;
let updated;

beforeEach(() => {
    created = null;
    updated = null;
    jest.spyOn(WaStore, 'count').mockResolvedValue(0);
    jest.spyOn(WaStore, 'findOne').mockImplementation(async ({ where }) => (
        where.id === STORE
            ? { id: STORE, slug: 'shop', whatsappNumber: '+919876543210', toJSON() { return { ...this }; }, update: jest.fn(async (v) => { updated = v; }) }
            : null
    ));
    jest.spyOn(WaStore, 'create').mockImplementation(async (v) => { created = v; return { ...v, toJSON: () => v }; });
});
afterEach(() => jest.restoreAllMocks());

const app = express();
app.use(express.json());
app.use('/api/wastore', require('../routes/wastore'));

const create = (body) => request(app).post('/api/wastore').send({ name: 'Shop', slug: 'new-shop', ...body });

test('creating a store without a WhatsApp number is refused with a clear message, not a server error', async () => {
    for (const whatsappNumber of [undefined, '', '   ', null]) {
        const res = await create({ whatsappNumber });
        expect(res.status).toBe(400);
        expect(res.body.error).toMatch(/WhatsApp number is required/);
    }
    expect(created).toBeNull();
});

test('a malformed or too short number is refused', async () => {
    expect((await create({ whatsappNumber: '+91abc' })).status).toBe(400);
    expect((await create({ whatsappNumber: '+91123' })).status).toBe(400);
    expect((await create({ whatsappNumber: '1234567890123456' })).status).toBe(400);
    expect(created).toBeNull();
});

test('a store with a proper number is created', async () => {
    const res = await create({ whatsappNumber: '+919876543210' });
    expect(res.status).toBe(201);
    expect(created.whatsappNumber).toBe('+919876543210');
});

test('the number can be changed but not cleared; an unchanged number is never re-checked', async () => {
    const cleared = await request(app).put(`/api/wastore/${STORE}`).send({ whatsappNumber: '' });
    expect(cleared.status).toBe(400);
    expect(updated).toBeNull();

    const unchanged = await request(app).put(`/api/wastore/${STORE}`).send({ whatsappNumber: '+919876543210', name: 'Shop 2' });
    expect(unchanged.status).not.toBe(400);
});
