/**
 * Store owner resets a store customer's password: ownership, store scoping, hashing like
 * sign-up, minimum length, rate limit, nothing leaked, and old storefront logins signed out.
 * Models are stubbed; no database.
 */
const express = require('express');
const request = require('supertest');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';

const mockStores = [];
const mockCustomers = [];
let mockUser = null;

jest.mock('../middleware/auth', () => (req, res, next) => { req.user = { ...mockUser }; next(); });
const mockMatches = (row, where = {}) => Object.entries(where).every(([k, v]) => row[k] === v);
jest.mock('../models/WaStore', () => ({
    findOne: async ({ where }) => mockStores.find((s) => mockMatches(s, where)) || null,
}));
jest.mock('../models/StoreCustomer', () => ({
    findOne: async ({ where }) => mockCustomers.find((c) => mockMatches(c, where)) || null,
    findByPk: async (id) => mockCustomers.find((c) => c.id === id) || null,
}));

const router = require('../routes/wastoreCustomerPassword');
const storeCustomerAuth = require('../middleware/storeCustomerAuth');

const app = express();
app.use(express.json());
app.use('/api/wastore/:storeId/customers', router);
app.get('/me', storeCustomerAuth, (req, res) => res.json({ id: req.storeCustomer.id }));

const STORE_A = '11111111-1111-4111-8111-111111111111';
const STORE_B = '22222222-2222-4222-8222-222222222222';
const CUST_A = 'cccccccc-cccc-4ccc-8ccc-cccccccccca1';
const CUST_OTP = 'cccccccc-cccc-4ccc-8ccc-cccccccccca2';
const CUST_B = 'cccccccc-cccc-4ccc-8ccc-cccccccccbb1';
const OLD_HASH = bcrypt.hashSync('old-password', 10);

let userSeq = 0;
const owner = (id) => { userSeq += 1; return { id, realId: `${id}-${userSeq}`, parentUserId: null, teamRole: 'owner' }; };
const url = (store, cust) => `/api/wastore/${store}/customers/${cust}/reset-password`;
const customerRow = (data) => ({ ...data, saved: 0, async save() { this.saved += 1; } });

beforeEach(() => {
    mockStores.length = 0;
    mockCustomers.length = 0;
    mockStores.push({ id: STORE_A, userId: 'owner-a' }, { id: STORE_B, userId: 'owner-b' });
    mockCustomers.push(
        customerRow({ id: CUST_A, storeId: STORE_A, password: OLD_HASH, resetToken: 'pending', resetTokenExpiry: new Date(), passwordChangedAt: null }),
        customerRow({ id: CUST_OTP, storeId: STORE_A, password: null, passwordChangedAt: null }),
        customerRow({ id: CUST_B, storeId: STORE_B, password: OLD_HASH, passwordChangedAt: null }),
    );
    mockUser = owner('owner-a');
});

test('owner sets a new password, hashed like sign-up, and nothing secret comes back', async () => {
    const res = await request(app).post(url(STORE_A, CUST_A)).send({ password: 'new-pass-123' });
    expect(res.status).toBe(200);
    const c = mockCustomers.find((x) => x.id === CUST_A);
    expect(c.saved).toBe(1);
    expect(c.password).not.toBe('new-pass-123');
    expect(c.password).toMatch(/^\$2[aby]\$10\$/); // bcrypt, cost 10 (same as register)
    expect(await bcrypt.compare('new-pass-123', c.password)).toBe(true);
    expect(await bcrypt.compare('old-password', c.password)).toBe(false);
    expect(c.resetToken).toBeNull();
    expect(c.resetTokenExpiry).toBeNull();
    expect(c.passwordChangedAt).toBeInstanceOf(Date);
    const body = JSON.stringify(res.body);
    expect(body).not.toContain('new-pass-123');
    expect(body).not.toContain('$2');
});

test('another owner\'s store, or a customer of another store, is 404 and unchanged', async () => {
    const r1 = await request(app).post(url(STORE_B, CUST_B)).send({ password: 'new-pass-123' });
    expect(r1.status).toBe(404);
    const r2 = await request(app).post(url(STORE_A, CUST_B)).send({ password: 'new-pass-123' });
    expect(r2.status).toBe(404);
    expect(mockCustomers.find((x) => x.id === CUST_B).password).toBe(OLD_HASH);
    const r3 = await request(app).post(url('not-a-uuid', CUST_A)).send({ password: 'new-pass-123' });
    expect(r3.status).toBe(404);
});

test('same 6-character minimum as sign-up; non-strings and over-long passwords refused', async () => {
    for (const password of ['12345', '', undefined, 1234567, ['abcdefg'], 'x'.repeat(73)]) {
        const res = await request(app).post(url(STORE_A, CUST_A)).send({ password });
        expect(res.status).toBe(400);
    }
    expect((await request(app).post(url(STORE_A, CUST_A)).send({ password: '123456' })).status).toBe(200);
    expect(mockCustomers.find((x) => x.id === CUST_A).saved).toBe(1);
});

test('a WhatsApp-code-only customer has no password to reset', async () => {
    const res = await request(app).post(url(STORE_A, CUST_OTP)).send({ password: 'new-pass-123' });
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('no_password_login');
    expect(mockCustomers.find((x) => x.id === CUST_OTP).password).toBeNull();
});

test('team admins may reset; other team members may not', async () => {
    mockUser = { id: 'owner-a', realId: 'member-1', parentUserId: 'owner-a', teamRole: 'custom', teamPermissions: ['menu_wastore'] };
    expect((await request(app).post(url(STORE_A, CUST_A)).send({ password: 'new-pass-123' })).status).toBe(403);
    mockUser = { id: 'owner-a', realId: 'member-2', parentUserId: 'owner-a', teamRole: 'admin' };
    expect((await request(app).post(url(STORE_A, CUST_A)).send({ password: 'new-pass-123' })).status).toBe(200);
});

test('rate limited per signed-in person: the 11th reset in 15 minutes is refused', async () => {
    for (let i = 0; i < 10; i += 1) {
        expect((await request(app).post(url(STORE_A, CUST_A)).send({ password: `pass-${i}-xyz` })).status).toBe(200);
    }
    const res = await request(app).post(url(STORE_A, CUST_A)).send({ password: 'pass-final' });
    expect(res.status).toBe(429);
    mockUser = owner('owner-a'); // someone else is not affected
    expect((await request(app).post(url(STORE_A, CUST_A)).send({ password: 'pass-other' })).status).toBe(200);
});

test('the password is never logged, even when saving fails', async () => {
    const spies = ['log', 'error', 'warn', 'info'].map((m) => jest.spyOn(console, m).mockImplementation(() => {}));
    mockCustomers.find((x) => x.id === CUST_A).save = async () => { throw new Error('db down'); };
    const res = await request(app).post(url(STORE_A, CUST_A)).send({ password: 'secret-never-log' });
    expect(res.status).toBe(500);
    const logged = JSON.stringify(spies.map((s) => s.mock.calls));
    expect(logged).not.toContain('secret-never-log');
    spies.forEach((s) => s.mockRestore());
});

test('after a reset, storefront logins from before it are signed out; new logins work', async () => {
    const sign = (iat) => jwt.sign({ storeCustomer: { id: CUST_A, storeId: STORE_A }, iat }, process.env.JWT_SECRET, { algorithm: 'HS256' });
    const before = sign(Math.floor(Date.now() / 1000) - 60);
    expect((await request(app).get('/me').set('Authorization', `Bearer ${before}`)).status).toBe(200);

    expect((await request(app).post(url(STORE_A, CUST_A)).send({ password: 'new-pass-123' })).status).toBe(200);

    const stale = await request(app).get('/me').set('Authorization', `Bearer ${before}`);
    expect(stale.status).toBe(401);
    const after = sign(Math.floor(Date.now() / 1000) + 1);
    expect((await request(app).get('/me').set('Authorization', `Bearer ${after}`)).status).toBe(200);
});
