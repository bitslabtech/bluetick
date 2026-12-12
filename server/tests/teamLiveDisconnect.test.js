/**
 * Live (socket) connections follow the same access rules as HTTP: a disabled or removed
 * team member, a deleted/suspended account or an ended session cannot keep or open one.
 * Found live on staging: a disabled member's open socket kept getting team events and a
 * new one was accepted. Models, auth and socket stubbed; no DB.
 */
jest.mock('../middleware/auth', () => (req, res, next) => { req.user = { id: 'owner', parentUserId: null }; next(); });
jest.mock('../models/User', () => ({ findOne: jest.fn() }));
jest.mock('../models/Plan', () => ({}));
jest.mock('../models/Contact', () => ({}));
jest.mock('../models/Template', () => ({}));
jest.mock('../models/Message', () => ({}));
jest.mock('../utils/logger', () => jest.fn(async () => {}));
jest.mock('../socket', () => {
    const actual = jest.requireActual('../socket');
    return { isUserOnline: () => false, disconnectUser: jest.fn(), socketRefusal: actual.socketRefusal };
});

const express = require('express');
const request = require('supertest');
const User = require('../models/User');
const { disconnectUser, socketRefusal } = require('../socket');

const app = express();
app.use(express.json());
app.use('/api/team', require('../routes/team'));

const member = () => ({ id: 'm1', email: 'm@x.test', parentUserId: 'owner', save: jest.fn(async () => {}) });

beforeEach(() => jest.clearAllMocks());

test('disabling a member closes their live connection', async () => {
    User.findOne.mockResolvedValue(member());
    const res = await request(app).patch('/api/team/m1/status').send({ disabled: true });
    expect(res.status).toBe(200);
    expect(disconnectUser).toHaveBeenCalledWith('m1');
});

test('re-enabling a member does not disconnect anyone', async () => {
    User.findOne.mockResolvedValue(member());
    const res = await request(app).patch('/api/team/m1/status').send({ disabled: false });
    expect(res.status).toBe(200);
    expect(disconnectUser).not.toHaveBeenCalled();
});

test('removing a member closes their live connection', async () => {
    User.findOne.mockResolvedValue(member());
    const res = await request(app).delete('/api/team/m1');
    expect(res.status).toBe(200);
    expect(disconnectUser).toHaveBeenCalledWith('m1');
});

describe('socketRefusal (who may open a live connection)', () => {
    const now = Math.floor(Date.now() / 1000);
    test('an active owner or member is allowed', () => {
        expect(socketRefusal({ status: 'active', parentUserId: null }, now)).toBeNull();
        expect(socketRefusal({ status: 'active', parentUserId: 'o', teamMemberDisabled: false }, now)).toBeNull();
    });
    test('a disabled team member is refused', () => {
        expect(socketRefusal({ status: 'active', parentUserId: 'o', teamMemberDisabled: true }, now)).toMatch(/disabled/);
    });
    test('deleted and suspended accounts are refused', () => {
        expect(socketRefusal({ status: 'deleted' }, now)).toMatch(/deleted/);
        expect(socketRefusal({ status: 'suspended' }, now)).toMatch(/suspended/);
    });
    test('a token from before "log out everywhere" is refused; a newer one is not', () => {
        const revoked = new Date((now - 60) * 1000);
        expect(socketRefusal({ status: 'active', sessionsRevokedAt: revoked }, now - 120)).toMatch(/session/);
        expect(socketRefusal({ status: 'active', sessionsRevokedAt: revoked }, now)).toBeNull();
    });
    test('an unknown user is refused', () => {
        expect(socketRefusal(null, now)).toMatch(/not found/);
    });
});
