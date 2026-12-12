/**
 * Auth middleware, stage 2 (H5): a team member is governed by the workspace
 * OWNER's subscription. A member whose own sign-up trial expired is NOT locked
 * out while the owner's plan is active, and req.user carries the owner's plan.
 * A solo user with an expired plan is still blocked. jwt/models stubbed; no DB.
 */
process.env.JWT_SECRET = 'test-secret';

jest.mock('jsonwebtoken', () => ({ verify: jest.fn() }));
jest.mock('../models/User', () => ({ findByPk: jest.fn() }));
jest.mock('../models/SystemConfig', () => ({ getCachedConfig: jest.fn(async () => ({})) }));

const express = require('express');
const request = require('supertest');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const authMw = require('../middleware/auth');

const app = express();
app.use(authMw);
app.use((req, res) => res.json({ ok: true, user: req.user }));

const past = new Date('2020-01-01');
const future = new Date('2999-01-01');

beforeEach(() => {
    jest.clearAllMocks();
    jwt.verify.mockReturnValue({ user: { id: 'subject' }, iat: Math.floor(Date.now() / 1000) });
});

const authHdr = { Authorization: 'Bearer tok' };

test('team member is NOT blocked when the owner plan is active, and inherits it', async () => {
    const owner = { id: 'owner', isAdmin: false, plan: 'Pro', planId: 'p-pro', planStatus: 'Active', planExpiry: future };
    const member = { id: 'subject', isAdmin: false, parentUserId: 'owner', teamRole: 'editor', teamPermissions: [], teamPolicy: {}, plan: 'Free', planId: null, planStatus: 'Expired', planExpiry: past };
    jwt.verify.mockReturnValue({ user: { id: 'subject' }, iat: Math.floor(Date.now() / 1000) });
    User.findByPk.mockImplementation(async (id) => (id === 'owner' ? owner : member));

    const res = await request(app).get('/api/contacts').set(authHdr);
    expect(res.status).toBe(200);
    expect(res.body.user.plan).toBe('Pro');       // owner's, not member's "Free"
    expect(res.body.user.planId).toBe('p-pro');
    expect(res.body.user.planStatus).toBe('Active');
    expect(res.body.user.id).toBe('owner');         // queries act as the owner
});

test('solo user with an expired plan is still blocked', async () => {
    const solo = { id: 'subject', isAdmin: false, parentUserId: null, plan: 'Pro', planId: 'p-pro', planStatus: 'Expired', planExpiry: past };
    User.findByPk.mockResolvedValue(solo);

    const res = await request(app).get('/api/contacts').set(authHdr);
    expect(res.status).toBe(403);
    expect(res.body.code).toBe('PLAN_EXPIRED');
});

test('team member IS blocked when the owner plan is expired', async () => {
    const owner = { id: 'owner', isAdmin: false, plan: 'Pro', planId: 'p-pro', planStatus: 'Expired', planExpiry: past };
    const member = { id: 'subject', isAdmin: false, parentUserId: 'owner', plan: 'Pro', planId: 'p-pro', planStatus: 'Active', planExpiry: future };
    User.findByPk.mockImplementation(async (id) => (id === 'owner' ? owner : member));

    const res = await request(app).get('/api/contacts').set(authHdr);
    expect(res.status).toBe(403);
    expect(res.body.code).toBe('PLAN_EXPIRED');
});

test('billing path is allowed even when expired (so they can renew)', async () => {
    const solo = { id: 'subject', isAdmin: false, parentUserId: null, plan: 'Pro', planId: 'p-pro', planStatus: 'Expired', planExpiry: past };
    User.findByPk.mockResolvedValue(solo);

    const res = await request(app).get('/api/billing/info').set(authHdr);
    expect(res.status).toBe(200);
});
