/**
 * Stage 0 guards for the superadmin plan editor (plan-ids audit C1/C2/H2/H3/H6/M5).
 * Accounts and open orders reference a plan only by its name, so the editor must
 * refuse a rename or delete that would orphan them, refuse the internal system
 * plan, and keep names clean. Models are stubbed; no database.
 */
const express = require('express');
const request = require('supertest');

jest.mock('../middleware/auth', () => (req, res, next) => { req.user = { id: 'admin-1' }; next(); });
jest.mock('../middleware/admin', () => (req, res, next) => next());
jest.mock('../utils/logger', () => jest.fn(async () => {}));
jest.mock('../utils/cacheManager', () => ({
    createSimpleCache: () => ({ get: () => null, set: () => {}, clear: () => {} }),
    invalidate: jest.fn(),
    purgeAll: () => [],
}));
jest.mock('../models/Settings', () => ({}));
jest.mock('../models/SystemConfig', () => ({}));
jest.mock('axios', () => ({}));

jest.mock('../utils/planRules', () => ({
    INTERNAL_PLAN_NAMES: ['System CRM'],
    isPlanPurchasable: jest.fn(() => true),
}));

jest.mock('../models/Plan', () => ({
    findByPk: jest.fn(),
    findOne: jest.fn(async () => null),
    findAll: jest.fn(async () => []),
    update: jest.fn(async () => [0]),
}));
jest.mock('../models/User', () => ({ count: jest.fn(async () => 0), update: jest.fn(async () => [0]) }));
jest.mock('../models/Transaction', () => ({ count: jest.fn(async () => 0) }));

const Plan = require('../models/Plan');
const User = require('../models/User');
const Transaction = require('../models/Transaction');
const cacheManager = require('../utils/cacheManager');

const app = express();
app.use(express.json());
app.use('/api/plans', require('../routes/plans'));

const ID = 'plan-1';
function fakePlan(overrides = {}) {
    const p = { id: ID, name: 'Pro', isDefault: false, coreFeatures: [], ...overrides };
    p.update = jest.fn(async (updates) => { Object.assign(p, updates); return p; });
    p.destroy = jest.fn(async () => {});
    return p;
}

beforeEach(() => {
    jest.clearAllMocks();
    Plan.findOne.mockResolvedValue(null);
    Plan.findAll.mockResolvedValue([]);
    User.count.mockResolvedValue(0);
    Transaction.count.mockResolvedValue(0);
});

describe('PUT /api/plans/:id rename guards', () => {
    // Stage 3: rename is SAFE now (accounts/orders resolve by planId). It records
    // the old name as an alias and propagates the new display name — never 409.
    test('allows a rename even with accounts on the plan, recording the old name as an alias', async () => {
        const plan = fakePlan();
        Plan.findByPk.mockResolvedValue(plan);
        User.count.mockResolvedValue(7);
        const res = await request(app).put(`/api/plans/${ID}`).send({ name: 'Pro Plus' });
        expect(res.status).toBe(200);
        expect(plan.update.mock.calls[0][0].name).toBe('Pro Plus');
        expect(plan.update.mock.calls[0][0].aliases).toContain('Pro');
        // Display name propagated to current subscribers, matched by planId.
        expect(User.update).toHaveBeenCalledWith({ plan: 'Pro Plus' }, { where: { planId: ID } });
    });

    test('allows a rename while a pending order references the plan (200, alias recorded)', async () => {
        const plan = fakePlan();
        Plan.findByPk.mockResolvedValue(plan);
        Transaction.count.mockResolvedValue(2);
        const res = await request(app).put(`/api/plans/${ID}`).send({ name: 'Pro Plus' });
        expect(res.status).toBe(200);
        expect(plan.update.mock.calls[0][0].aliases).toContain('Pro');
    });

    test('refuses renaming the internal system plan (403)', async () => {
        Plan.findByPk.mockResolvedValue(fakePlan({ name: 'System CRM' }));
        const res = await request(app).put(`/api/plans/${ID}`).send({ name: 'Renamed' });
        expect(res.status).toBe(403);
    });

    test('refuses a case-insensitive duplicate name (400)', async () => {
        Plan.findByPk.mockResolvedValue(fakePlan());
        Plan.findOne.mockResolvedValue({ id: 'other', name: 'STARTER' });
        const res = await request(app).put(`/api/plans/${ID}`).send({ name: 'starter' });
        expect(res.status).toBe(400);
        expect(res.body.error).toMatch(/already exists/i);
    });

    test('refuses a reserved line-item prefix (400)', async () => {
        Plan.findByPk.mockResolvedValue(fakePlan());
        const res = await request(app).put(`/api/plans/${ID}`).send({ name: 'Store: Pro' });
        expect(res.status).toBe(400);
    });

    test('refuses an empty name (400)', async () => {
        Plan.findByPk.mockResolvedValue(fakePlan());
        const res = await request(app).put(`/api/plans/${ID}`).send({ name: '   ' });
        expect(res.status).toBe(400);
    });

    test('allows a rename when nobody is on the plan, storing the trimmed name', async () => {
        const plan = fakePlan();
        Plan.findByPk.mockResolvedValue(plan);
        const res = await request(app).put(`/api/plans/${ID}`).send({ name: '  Pro Plus  ' });
        expect(res.status).toBe(200);
        expect(plan.update).toHaveBeenCalled();
        expect(plan.update.mock.calls[0][0].name).toBe('Pro Plus');
    });

    test('allows editing other fields on an in-use plan (same name is not a rename)', async () => {
        const plan = fakePlan();
        Plan.findByPk.mockResolvedValue(plan);
        User.count.mockResolvedValue(50);
        const res = await request(app).put(`/api/plans/${ID}`).send({ name: 'Pro', price: 999 });
        expect(res.status).toBe(200);
        expect(plan.update.mock.calls[0][0].price).toBe(999);
    });
});

describe('DELETE /api/plans/:id guards', () => {
    test('archives a plan in use instead of deleting it (decision #4)', async () => {
        const plan = fakePlan();
        Plan.findByPk.mockResolvedValue(plan);
        User.count.mockResolvedValue(3);
        const res = await request(app).delete(`/api/plans/${ID}`);
        expect(res.status).toBe(200);
        expect(res.body.archived).toBe(true);
        expect(res.body.users).toBe(3);
        expect(plan.destroy).not.toHaveBeenCalled();
        // Hidden from sale, kept for existing subscribers.
        expect(plan.update).toHaveBeenCalledWith({ isActive: false, isPublic: false });
    });

    test('deleted accounts still on the plan do not count as subscribers', async () => {
        const plan = fakePlan();
        Plan.findByPk.mockResolvedValue(plan);
        await request(app).delete(`/api/plans/${ID}`);
        const { Op } = require('sequelize');
        expect(User.count.mock.calls[0][0].where.status).toEqual({ [Op.ne]: 'deleted' });
    });

    test('refuses deleting the internal system plan (403)', async () => {
        const plan = fakePlan({ name: 'System CRM' });
        Plan.findByPk.mockResolvedValue(plan);
        const res = await request(app).delete(`/api/plans/${ID}`);
        expect(res.status).toBe(403);
        expect(plan.destroy).not.toHaveBeenCalled();
    });

    test('deletes a plan nobody uses', async () => {
        const plan = fakePlan({ name: 'Unused' });
        Plan.findByPk.mockResolvedValue(plan);
        const res = await request(app).delete(`/api/plans/${ID}`);
        expect(res.status).toBe(200);
        expect(plan.destroy).toHaveBeenCalled();
        expect(cacheManager.invalidate).toHaveBeenCalledWith('seo_render_plans');
    });
});

describe('DELETE the default plan', () => {
    test('is refused and nothing changes', async () => {
        const plan = fakePlan({ isDefault: true });
        Plan.findByPk.mockResolvedValue(plan);
        const res = await request(app).delete(`/api/plans/${ID}`);
        expect(res.status).toBe(409);
        expect(res.body.code).toBe('PLAN_IS_DEFAULT');
        expect(plan.destroy).not.toHaveBeenCalled();
        expect(plan.update).not.toHaveBeenCalled();
    });
});

describe('DELETE with a bank-transfer request waiting', () => {
    test('archives (never deletes) and reports the waiting request, with no subscribers at all', async () => {
        const plan = fakePlan();
        Plan.findByPk.mockResolvedValue(plan);
        User.count.mockResolvedValue(0);
        Transaction.count.mockImplementation(async ({ where }) => (Array.isArray(where.status) ? 1 : 0));
        const res = await request(app).delete(`/api/plans/${ID}`);
        expect(res.status).toBe(200);
        expect(res.body).toMatchObject({ archived: true, bankRequests: 1 });
        expect(res.body.message).toMatch(/waiting for approval/);
        expect(plan.destroy).not.toHaveBeenCalled();
    });
});

describe('GET /api/plans/:id/public (L6 single-plan, purchasable-only)', () => {
    const { isPlanPurchasable } = require('../utils/planRules');

    test('returns a purchasable plan by id', async () => {
        Plan.findByPk.mockResolvedValue(fakePlan({ isPublic: true }));
        isPlanPurchasable.mockReturnValue(true);
        const res = await request(app).get(`/api/plans/${ID}/public`);
        expect(res.status).toBe(200);
        expect(res.body.id).toBe(ID);
    });

    test('404s a non-purchasable (hidden/internal) plan rather than leaking it', async () => {
        Plan.findByPk.mockResolvedValue(fakePlan({ isPublic: false }));
        isPlanPurchasable.mockReturnValue(false);
        const res = await request(app).get(`/api/plans/${ID}/public`);
        expect(res.status).toBe(404);
    });
});
