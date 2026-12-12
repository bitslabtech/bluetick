/**
 * A team member deleted by the superadmin keeps parentUserId (for history) but must not
 * hold a seat or show on the owner's team. Found live on staging: after deleting the only
 * member of a 1-seat team the owner could not invite anyone. Models stubbed; no DB.
 */
process.env.JWT_SECRET = 'test-secret';
jest.mock('../middleware/auth', () => (req, res, next) => { req.user = { id: 'owner', parentUserId: null }; next(); });
jest.mock('../models/User', () => ({ count: jest.fn(), findAll: jest.fn(), findByPk: jest.fn() }));
jest.mock('../models/Plan', () => ({}));
jest.mock('../models/Contact', () => ({}));
jest.mock('../models/Template', () => ({}));
jest.mock('../models/Message', () => ({}));
jest.mock('../utils/logger', () => jest.fn(async () => {}));
jest.mock('../socket', () => ({ isUserOnline: () => false, disconnectUser: jest.fn() }));
jest.mock('../services/accountPlan', () => ({ resolvePlanForUser: jest.fn(async () => ({ teamMemberLimit: 1 })) }));

const express = require('express');
const request = require('supertest');
const { Op } = require('sequelize');
const User = require('../models/User');

const app = express();
app.use(express.json());
app.use('/api/team', require('../routes/team'));

// Stand-in for the database: one member, deleted.
const rows = [{ id: 'm1', parentUserId: 'owner', status: 'deleted' }];
const matches = (where, r) => r.parentUserId === where.parentUserId
    && (!where.status || (where.status[Op.ne] !== undefined ? r.status !== where.status[Op.ne] : r.status === where.status));

beforeEach(() => {
    jest.clearAllMocks();
    User.count.mockImplementation(async ({ where }) => rows.filter(r => matches(where, r)).length);
});

test('a deleted member does not use up a seat: the owner can invite again', async () => {
    const res = await request(app).post('/api/team/invite').send({ role: 'viewer' });
    expect(res.status).toBe(200);
    expect(res.body.token).toBeTruthy();
});

test('an active member still uses the seat', async () => {
    rows[0].status = 'active';
    const res = await request(app).post('/api/team/invite').send({ role: 'viewer' });
    rows[0].status = 'deleted';
    expect(res.status).toBe(403);
});

test('the team list leaves deleted members out', async () => {
    User.findAll.mockResolvedValue([]);
    await request(app).get('/api/team');
    const where = User.findAll.mock.calls[0][0].where[Op.or];
    const memberClause = where.find(c => c.parentUserId === 'owner');
    expect(memberClause.status[Op.ne]).toBe('deleted');
});
