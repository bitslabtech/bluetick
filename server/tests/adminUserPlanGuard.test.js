/**
 * Stage 0 guard for PUT /api/admin/users/:id (plan-ids audit H3): an account
 * references its plan only by name, so the admin editor must refuse an unknown
 * plan name rather than leave the user on a plan that no lookup will find.
 * Models are stubbed; no database.
 */
const express = require('express');
const request = require('supertest');

jest.mock('../middleware/auth', () => (req, res, next) => { req.user = { id: 'admin-1' }; next(); });
jest.mock('../middleware/admin', () => (req, res, next) => next());
jest.mock('../config/database', () => ({ sequelize: {} }));
jest.mock('bcryptjs', () => ({ genSalt: async () => 's', hash: async () => 'h' }));
jest.mock('jsonwebtoken', () => ({ sign: () => 't' }));
jest.mock('../utils/logger', () => jest.fn(async () => {}));
jest.mock('../utils/cookieHelper', () => ({ setAuthCookies: () => {}, clearAuthCookies: () => {} }));

jest.mock('../models/User', () => ({ findByPk: jest.fn(), findOne: jest.fn(async () => null) }));
jest.mock('../models/Plan', () => ({ findOne: jest.fn(async () => null) }));
const User = require('../models/User');
const Plan = require('../models/Plan');
jest.mock('../models/MessageLog', () => ({}));
jest.mock('../models/ChatMessage', () => ({}));
jest.mock('../models/Contact', () => ({ findOne: jest.fn(async () => null) }));
jest.mock('../models/Transaction', () => ({}));
jest.mock('../models/ActivityLog', () => ({ create: jest.fn(async () => {}) }));
jest.mock('../models/SystemNotification', () => ({}));
jest.mock('../models/AiTokenLog', () => ({}));
jest.mock('../models/Message', () => ({}));
jest.mock('../models/Vcard', () => ({}));
jest.mock('../models/WaStore', () => ({}));
jest.mock('../models/ReferralReward', () => ({}));
jest.mock('../models/SystemConfig', () => ({ getCachedConfig: jest.fn(async () => ({ settings: {} })) }));

const app = express();
app.use(express.json());
app.use('/api/admin', require('../routes/admin'));

const UID = 'user-2';
function fakeUser(overrides = {}) {
    const u = {
        id: UID, name: 'Jo', email: 'jo@x.com', isAdmin: false,
        plan: 'Pro', planStatus: 'Active', planExpiry: null, phone: null, ...overrides,
    };
    u.save = jest.fn(async () => u);
    return u;
}

beforeEach(() => {
    jest.clearAllMocks();
    Plan.findOne.mockResolvedValue(null);
});

test('refuses an unknown plan name (400) and does not save', async () => {
    const u = fakeUser();
    User.findByPk.mockResolvedValue(u);
    const res = await request(app).put(`/api/admin/users/${UID}`).send({ plan: 'Platnum' });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/unknown plan/i);
    expect(u.save).not.toHaveBeenCalled();
});

test('accepts "Free" without a plan lookup', async () => {
    const u = fakeUser({ plan: 'Pro' });
    User.findByPk.mockResolvedValue(u);
    const res = await request(app).put(`/api/admin/users/${UID}`).send({ plan: 'Free' });
    expect(res.status).toBe(200);
    expect(Plan.findOne).not.toHaveBeenCalled();
    expect(u.plan).toBe('Free');
});

test('accepts a plan name that exists', async () => {
    const u = fakeUser({ plan: 'Free' });
    User.findByPk.mockResolvedValue(u);
    Plan.findOne.mockResolvedValue({ name: 'Gold', interval: 'month' });
    const res = await request(app).put(`/api/admin/users/${UID}`).send({ plan: 'Gold' });
    expect(res.status).toBe(200);
    expect(u.plan).toBe('Gold');
    expect(u.save).toHaveBeenCalled();
});
