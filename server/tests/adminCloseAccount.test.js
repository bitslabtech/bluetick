/**
 * Superadmin "Delete User": closes the account for the 90-day grace period by default (restorable,
 * nothing deleted), or wipes it at once with ?now=1. A closed owner locks their team out.
 * AccountDeletion, models and auth are stubbed; no database.
 */
process.env.JWT_SECRET = 'test-secret';
const express = require('express');
const request = require('supertest');

jest.mock('../middleware/admin', () => (req, res, next) => next());
jest.mock('../config/database', () => ({ sequelize: {} }));
jest.mock('bcryptjs', () => ({ genSalt: async () => 's', hash: async () => 'temp-hash' }));
jest.mock('jsonwebtoken', () => ({ sign: () => 't', verify: jest.fn() }));
jest.mock('../utils/logger', () => jest.fn(async () => {}));
jest.mock('../utils/cookieHelper', () => ({ setAuthCookies: () => {}, clearAuthCookies: () => {} }));
jest.mock('../models/User', () => ({ findByPk: jest.fn(), findOne: jest.fn(async () => null) }));
jest.mock('../models/SystemConfig', () => ({ getCachedConfig: jest.fn(async () => ({ settings: {} })) }));
for (const m of ['Plan', 'MessageLog', 'ChatMessage', 'Contact', 'Transaction', 'SystemNotification', 'AiTokenLog', 'Message', 'Vcard', 'WaStore', 'ReferralReward']) {
    jest.mock(`../models/${m}`, () => ({}));
}
jest.mock('../models/ActivityLog', () => ({ create: jest.fn(async () => {}) }));
jest.mock('../services/AccountDeletion', () => {
    const actual = jest.requireActual('../services/AccountDeletion');
    return {
        GRACE_DAYS: 90, ANON_DOMAIN: '@deleted.invalid',
        isPendingAdminDeletion: actual.isPendingAdminDeletion,
        scheduleAdminDeletion: jest.fn(async (u) => { u.status = 'suspended'; u.deletionScheduledFor = new Date(Date.now() + 90 * 86400000); return u.deletionScheduledFor; }),
        restoreAdminDeletion: jest.fn(async (u) => { u.status = 'active'; u.deletionScheduledFor = null; }),
        deleteNow: jest.fn(async (u) => { u.status = 'deleted'; return 2; }),
    };
});

const jwt = require('jsonwebtoken');
const User = require('../models/User');
const AccountDeletion = require('../services/AccountDeletion');

// The admin router behind a stub superadmin session
jest.mock('../middleware/auth', () => {
    const real = jest.requireActual('../middleware/auth');
    const stub = (req, res, next) => { req.user = { id: 'admin-1' }; next(); };
    stub.real = real;
    return stub;
});
const app = express();
app.use(express.json());
app.use('/api/admin', require('../routes/admin'));

let target;
beforeEach(() => {
    jest.clearAllMocks();
    target = { id: 'u1', email: 'shop@x.in', name: 'Shop', status: 'active', isAdmin: false, parentUserId: null, deletionScheduledFor: null, password: 'own-hash', save: jest.fn(async () => {}) };
    User.findByPk.mockImplementation(async (id) => (id === 'u1' ? target : null));
});

test('Delete User closes the account for 90 days; nothing is wiped', async () => {
    const res = await request(app).delete('/api/admin/users/u1');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('suspended');
    expect(res.body.message).toMatch(/90 days/);
    expect(AccountDeletion.scheduleAdminDeletion).toHaveBeenCalledWith(target);
    expect(AccountDeletion.deleteNow).not.toHaveBeenCalled();
});

test('Delete now wipes at once (with the team)', async () => {
    const res = await request(app).delete('/api/admin/users/u1?now=1');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('deleted');
    expect(res.body.message).toMatch(/2 team member/);
    expect(AccountDeletion.deleteNow).toHaveBeenCalledWith(target);
    expect(AccountDeletion.scheduleAdminDeletion).not.toHaveBeenCalled();
});

test('a closed account is restored as it was, keeping its own password', async () => {
    target.status = 'suspended';
    target.deletionScheduledFor = new Date(Date.now() + 86400000);
    const res = await request(app).patch('/api/admin/users/u1/reactivate');
    expect(res.status).toBe(200);
    expect(res.body.restored).toBe(true);
    expect(target.status).toBe('active');
    expect(target.password).toBe('own-hash');
});

test('an already wiped account still gets reactivated with a temporary password; an anonymised one cannot', async () => {
    target.status = 'deleted';
    let res = await request(app).patch('/api/admin/users/u1/reactivate');
    expect(res.status).toBe(200);
    expect(target.password).toBe('temp-hash');

    target.status = 'deleted';
    target.email = 'deleted-u1@deleted.invalid';
    res = await request(app).patch('/api/admin/users/u1/reactivate');
    expect(res.status).toBe(400);
});

test('deleting an already deleted account is refused', async () => {
    target.status = 'deleted';
    const res = await request(app).delete('/api/admin/users/u1');
    expect(res.status).toBe(400);
});

describe('auth middleware', () => {
    const mw = require('../middleware/auth').real;
    const authApp = express();
    authApp.use(mw);
    authApp.use((req, res) => res.json({ ok: true }));

    test("a closed owner's team member is signed out; a closed account gets a clear message", async () => {
        jwt.verify.mockReturnValue({ user: { id: 'm1' }, iat: Math.floor(Date.now() / 1000) });
        const owner = { id: 'o1', status: 'suspended', deletionScheduledFor: new Date() };
        const member = { id: 'm1', status: 'active', parentUserId: 'o1', planStatus: 'Active' };
        User.findByPk.mockImplementation(async (id) => (id === 'o1' ? owner : member));
        let res = await request(authApp).get('/x').set('Authorization', 'Bearer t');
        expect(res.status).toBe(401);
        expect(res.body).toMatchObject({ code: 'SESSION_INVALID', error: 'This workspace has been closed.' });

        jwt.verify.mockReturnValue({ user: { id: 'o1' }, iat: Math.floor(Date.now() / 1000) });
        res = await request(authApp).get('/x').set('Authorization', 'Bearer t');
        expect(res.status).toBe(401);
        expect(res.body.error).toBe('This account has been closed.');
    });
});
