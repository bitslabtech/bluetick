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
        releaseDeletedIdentity: jest.fn(async () => 0),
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

test('a deleted account (wiped or anonymised) cannot be reactivated', async () => {
    for (const email of ['shop@x.in', 'deleted-u1@deleted.invalid']) {
        Object.assign(target, { status: 'deleted', email });
        const res = await request(app).patch('/api/admin/users/u1/reactivate');
        expect(res.status).toBe(400);
        expect(res.body.error).toMatch(/deleted.*can't be restored/);
        expect(target.status).toBe('deleted');
        expect(target.password).toBe('own-hash');
    }
});

test('an account suspended some other way still gets a temporary password', async () => {
    target.status = 'suspended';
    const res = await request(app).patch('/api/admin/users/u1/reactivate');
    expect(res.status).toBe(200);
    expect(target).toMatchObject({ status: 'active', password: 'temp-hash' });
});

test('deleting an already deleted account is refused', async () => {
    target.status = 'deleted';
    const res = await request(app).delete('/api/admin/users/u1');
    expect(res.status).toBe(400);
});

test('closing an account that is already closed keeps its deletion date', async () => {
    const when = new Date('2027-03-10T03:12:05Z');
    Object.assign(target, { status: 'suspended', deletionScheduledFor: when });
    const res = await request(app).delete('/api/admin/users/u1');
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/already closed.*2027-03-10/);
    expect(AccountDeletion.scheduleAdminDeletion).not.toHaveBeenCalled();
    expect(target.deletionScheduledFor).toBe(when);
    // "Delete now" still works on it
    const now = await request(app).delete('/api/admin/users/u1?now=1');
    expect(now.status).toBe(200);
});

describe('Add User: new users start on a plan trial', () => {
    const Plan = require('../models/Plan');
    beforeEach(() => {
        Plan.findOne = jest.fn(async ({ where }) => ({ PRO: { name: 'PRO', trialDays: 14 }, Paid: { name: 'Paid', trialDays: 0 } })[where.name] || null);
        User.create = jest.fn(async (d) => ({ id: 'n1', ...d }));
    });
    const add = (plan) => request(app).post('/api/admin/users').send({ name: 'New', email: 'new@x.in', password: 'Secret123!', ...(plan !== undefined && { plan }) });

    test('no plan, or "Free", is refused', async () => {
        for (const plan of [undefined, '', 'Free']) {
            const res = await add(plan);
            expect(res.status).toBe(400);
            expect(res.body.error).toMatch(/plan with a free trial/);
        }
        expect(User.create).not.toHaveBeenCalled();
    });

    test("a deleted account's email is released before the duplicate check", async () => {
        await add('PRO');
        expect(AccountDeletion.releaseDeletedIdentity).toHaveBeenCalledWith({ email: 'new@x.in' });
    });

    test('a plan without a trial is refused; a trial plan starts the trial', async () => {
        expect((await add('Paid')).status).toBe(400);
        const res = await add('PRO');
        expect(res.status).toBe(200);
        expect(res.body).toMatchObject({ plan: 'PRO', planStatus: 'Trial' });
        expect(User.create).toHaveBeenCalledWith(expect.objectContaining({ plan: 'PRO', planStatus: 'Trial', hasUsedTrial: true }));
    });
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
