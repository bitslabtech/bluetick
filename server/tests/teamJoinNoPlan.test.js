/**
 * Accepting a team invite. A new sign-up often has no plan of its own (no trial on the
 * default plan, or the "Free" sentinel); after joining they use the owner's plan, so the
 * plan checks must not stop the join itself. Everything else stays locked. No DB.
 */
process.env.JWT_SECRET = 'test-secret';

jest.mock('jsonwebtoken', () => ({ verify: jest.fn() }));
jest.mock('../models/User', () => ({ findByPk: jest.fn() }));
jest.mock('../models/Plan', () => ({ findByPk: jest.fn(async () => null), findAll: jest.fn(async () => []) }));
jest.mock('../models/SystemConfig', () => ({ getCachedConfig: jest.fn(async () => ({})) }));

const express = require('express');
const request = require('supertest');
const jwt = require('jsonwebtoken');
const User = require('../models/User');

const app = express();
app.use(require('../middleware/auth'));
app.use((req, res) => res.json({ ok: true }));

const auth = { Authorization: 'Bearer tok' };
const noPlanUser = { id: 'u1', isAdmin: false, parentUserId: null, plan: 'Free', planId: null, planStatus: 'Active', planExpiry: null };

beforeEach(() => {
    jest.clearAllMocks();
    jwt.verify.mockReturnValue({ user: { id: 'u1' }, iat: Math.floor(Date.now() / 1000) });
    User.findByPk.mockResolvedValue(noPlanUser);
});

test('a user with no plan can accept a team invite', async () => {
    const res = await request(app).post('/api/team/join').set(auth);
    expect(res.status).toBe(200);
});

test('a pending (unpaid) sign-up can accept a team invite', async () => {
    User.findByPk.mockResolvedValue({ ...noPlanUser, planStatus: 'Pending' });
    const res = await request(app).post('/api/team/join').set(auth);
    expect(res.status).toBe(200);
});

test('the same user is still locked out of everything else', async () => {
    const res = await request(app).get('/api/contacts').set(auth);
    expect(res.status).toBe(403);
    expect(res.body.code).toBe('PLAN_REQUIRED');
});

test('other team routes are not opened up', async () => {
    const res = await request(app).post('/api/team/invite').set(auth);
    expect(res.status).toBe(403);
});
