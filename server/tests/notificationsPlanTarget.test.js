/**
 * Sending a broadcast to one plan's subscribers. The plan lookup used to compare the plan NAME
 * with the uuid id column, which Postgres rejects, so every send to a plan failed with a 500.
 */
const express = require('express');
const request = require('supertest');

jest.mock('../middleware/auth', () => (req, res, next) => { req.user = { id: 'admin-1', isAdmin: true }; next(); });
jest.mock('../middleware/admin', () => (req, res, next) => next());
jest.mock('../models/Plan', () => ({ findOne: jest.fn() }));
jest.mock('../models/User', () => ({ findByPk: jest.fn() }));
jest.mock('../models/SystemNotification', () => ({ create: jest.fn(async (row) => ({ id: 'n1', ...row })) }));

const Plan = require('../models/Plan');
const SystemNotification = require('../models/SystemNotification');

const app = express();
app.use(express.json());
app.use('/api/notifications', require('../routes/notifications'));

const PLAN_ID = '171a7532-a25c-4815-96aa-9ccb41017e9b';
const send = (targetValue) => request(app).post('/api/notifications')
    .send({ title: 'T', message: 'M', targetType: 'Plan Subscribers', targetValue });

beforeEach(() => {
    jest.clearAllMocks();
    Plan.findOne.mockResolvedValue({ id: PLAN_ID, name: 'PRO' });
});

test('a plan id is looked up by id, and the notice is stored against that plan id', async () => {
    const res = await send(PLAN_ID);
    expect(res.status).toBe(200);
    expect(Plan.findOne).toHaveBeenCalledWith({ where: { id: PLAN_ID } });
    expect(SystemNotification.create).toHaveBeenCalledWith(expect.objectContaining({ targetPlanId: PLAN_ID, target: 'Plan: PRO' }));
});

test('a plan name is looked up by name only, never compared with the uuid column', async () => {
    const res = await send('PRO');
    expect(res.status).toBe(200);
    expect(Plan.findOne).toHaveBeenCalledWith({ where: { name: 'PRO' } });
});

test('an unknown plan is a 404', async () => {
    Plan.findOne.mockResolvedValue(null);
    const res = await send('Nope');
    expect(res.status).toBe(404);
    expect(SystemNotification.create).not.toHaveBeenCalled();
});
