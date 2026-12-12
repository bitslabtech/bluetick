/**
 * Team enable/disable (mid-session enforcement). A team member whose owner has
 * disabled them is blocked on every request with TEAM_MEMBER_DISABLED, naming the
 * owner. An active member is unaffected. jwt / models stubbed; no DB.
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

const future = new Date('2999-01-01');
const authHdr = { Authorization: 'Bearer tok' };

beforeEach(() => {
    jest.clearAllMocks();
    jwt.verify.mockReturnValue({ user: { id: 'member' }, iat: Math.floor(Date.now() / 1000) });
});

const activeOwner = { id: 'owner', isAdmin: false, company: 'Acme Co', name: 'Pat', plan: 'Pro', planId: 'p-pro', planStatus: 'Active', planExpiry: future };

test('a disabled team member is blocked on every request, naming the owner', async () => {
    const member = { id: 'member', isAdmin: false, parentUserId: 'owner', teamRole: 'editor', teamPermissions: [], teamPolicy: {}, teamMemberDisabled: true, plan: 'Pro', planId: 'p-pro', planStatus: 'Active', planExpiry: future };
    User.findByPk.mockImplementation(async (id) => (id === 'owner' ? activeOwner : member));

    const res = await request(app).get('/api/contacts').set(authHdr);
    expect(res.status).toBe(403);
    expect(res.body.code).toBe('TEAM_MEMBER_DISABLED');
    expect(res.body.error).toContain('Acme Co'); // owner's company shown
});

test('a disabled member is blocked even on an otherwise-exempt path (billing)', async () => {
    const member = { id: 'member', isAdmin: false, parentUserId: 'owner', teamRole: 'editor', teamPermissions: [], teamPolicy: {}, teamMemberDisabled: true, plan: 'Pro', planId: 'p-pro', planStatus: 'Active', planExpiry: future };
    User.findByPk.mockImplementation(async (id) => (id === 'owner' ? activeOwner : member));

    const res = await request(app).get('/api/billing').set(authHdr);
    expect(res.status).toBe(403);
    expect(res.body.code).toBe('TEAM_MEMBER_DISABLED');
});

test('an active (not disabled) team member passes', async () => {
    const member = { id: 'member', isAdmin: false, parentUserId: 'owner', teamRole: 'editor', teamPermissions: [], teamPolicy: {}, teamMemberDisabled: false, plan: 'Pro', planId: 'p-pro', planStatus: 'Active', planExpiry: future };
    User.findByPk.mockImplementation(async (id) => (id === 'owner' ? activeOwner : member));

    const res = await request(app).get('/api/contacts').set(authHdr);
    expect(res.status).toBe(200);
    expect(res.body.user.id).toBe('owner'); // acts as the owner's workspace
});

test('a solo owner is never treated as a disabled member', async () => {
    jwt.verify.mockReturnValue({ user: { id: 'owner' }, iat: Math.floor(Date.now() / 1000) });
    User.findByPk.mockImplementation(async () => ({ ...activeOwner, parentUserId: null, teamMemberDisabled: false }));

    const res = await request(app).get('/api/contacts').set(authHdr);
    expect(res.status).toBe(200);
});
