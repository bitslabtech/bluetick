/**
 * Admin members may manage the team unless the owner switches "Manage team" off for them
 * (teamPolicy.canManageTeam === false). Found on staging: admins saw the Team menu but every
 * Team action was owner-only. An admin manager can't change the owner, another admin or
 * themselves, and can't make anyone an admin or hand out "Manage team". Models stubbed; no DB.
 */
process.env.JWT_SECRET = 'test-secret';

let mockActingUser;
jest.mock('../middleware/auth', () => (req, res, next) => { req.user = { ...mockActingUser }; next(); });
jest.mock('../models/User', () => ({ count: jest.fn(), findAll: jest.fn(), findByPk: jest.fn(), findOne: jest.fn() }));
jest.mock('../models/Plan', () => ({}));
jest.mock('../models/Contact', () => ({ count: jest.fn(async () => 0), findAll: jest.fn(async () => []) }));
jest.mock('../models/Template', () => ({ count: jest.fn(async () => 0) }));
jest.mock('../models/Message', () => ({ count: jest.fn(async () => 0), findAll: jest.fn(async () => []) }));
jest.mock('../utils/logger', () => jest.fn(async () => {}));
jest.mock('../socket', () => ({ isUserOnline: () => false, disconnectUser: jest.fn() }));
jest.mock('../services/accountPlan', () => ({ resolvePlanForUser: jest.fn(async () => ({ teamMemberLimit: 3 })) }));

const express = require('express');
const request = require('supertest');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const { capabilitiesFor } = require('../config/permissions');
const requireCapability = require('../middleware/requireCapability');

const app = express();
app.use(express.json());
app.use('/api/team', require('../routes/team'));

// The auth middleware sets req.user.id to the OWNER's id for a member; realId is the member.
const owner = { id: 'owner', realId: 'owner', parentUserId: null, teamRole: 'owner' };
const adminMember = (policy = {}) => ({ id: 'owner', realId: 'adm1', parentUserId: 'owner', teamRole: 'admin', teamPolicy: policy });
const editorMember = { id: 'owner', realId: 'ed1', parentUserId: 'owner', teamRole: 'editor', teamPolicy: {} };

const row = (id, teamRole) => ({ id, teamRole, parentUserId: 'owner', email: `${id}@x`, teamPolicy: {}, save: jest.fn(async () => {}) });
let rows;

beforeEach(() => {
    jest.clearAllMocks();
    rows = { cust1: row('cust1', 'custom'), adm1: row('adm1', 'admin'), adm2: row('adm2', 'admin') };
    User.count.mockResolvedValue(1);
    User.findAll.mockResolvedValue([]);
    User.findByPk.mockImplementation(async (id) => (id === 'owner'
        ? { id: 'owner', parentUserId: null, extraTopupTeamMembers: 2, teamMemberTopupExpiry: new Date(Date.now() + 864e5) }
        : rows[id] || null));
    User.findOne.mockImplementation(async ({ where }) => (where.parentUserId === 'owner' ? rows[where.id] || null : null));
});

describe('who holds team:manage', () => {
    test('an admin member has it by default, and loses it when the owner switches it off', () => {
        expect(capabilitiesFor(adminMember())['team:manage']).toBe(true);
        expect(capabilitiesFor(adminMember({ canManageTeam: false }))['team:manage']).toBe(false);
        expect(capabilitiesFor(adminMember({ canManageTeam: false }))['settings:manage']).toBe(true);
    });
    test('the owner always has it; editors and custom members never do', () => {
        expect(capabilitiesFor(owner)['team:manage']).toBe(true);
        expect(capabilitiesFor(editorMember)['team:manage']).toBe(false);
        expect(capabilitiesFor({ ...editorMember, teamRole: 'custom', teamPolicy: { canManageTeam: true } })['team:manage']).toBe(false);
    });
    test('requireCapability follows the same switch', () => {
        const run = (user) => { const res = { status: jest.fn(() => res), json: jest.fn() }; const next = jest.fn(); requireCapability('team:manage')({ user }, res, next); return next.mock.calls.length; };
        expect(run(adminMember())).toBe(1);
        expect(run(adminMember({ canManageTeam: false }))).toBe(0);
    });
});

describe('an admin the owner allows', () => {
    beforeEach(() => { mockActingUser = adminMember(); });

    test('sees the team, with seats from the OWNER\'s plan and top-ups', async () => {
        const res = await request(app).get('/api/team');
        expect(res.status).toBe(200);
        expect(res.body.limit).toBe(5); // 3 plan + 2 owner top-up
        expect(User.findByPk).toHaveBeenCalledWith('owner');
    });

    test('can invite an ordinary member, but cannot hand out "Manage team"', async () => {
        const res = await request(app).post('/api/team/invite').send({ role: 'custom', permissions: [], teamPolicy: { inboxVisibility: 'see_all', canManageTeam: true } });
        expect(res.status).toBe(200);
        const decoded = jwt.verify(res.body.token, 'test-secret');
        expect(decoded.parentId).toBe('owner');
        expect(decoded.teamPolicy.canManageTeam).toBeUndefined();
    });

    test('cannot invite an admin', async () => {
        const res = await request(app).post('/api/team/invite').send({ role: 'admin' });
        expect(res.status).toBe(403);
    });

    test('can edit, disable and remove an ordinary member', async () => {
        expect((await request(app).put('/api/team/cust1/permissions').send({ role: 'custom', permissions: ['menu_contacts'] })).status).toBe(200);
        expect((await request(app).patch('/api/team/cust1/status').send({ disabled: true })).status).toBe(200);
        expect((await request(app).delete('/api/team/cust1')).status).toBe(200);
    });

    test('cannot promote a member to admin', async () => {
        const res = await request(app).put('/api/team/cust1/permissions').send({ role: 'admin', permissions: [] });
        expect(res.status).toBe(403);
        expect(rows.cust1.save).not.toHaveBeenCalled();
    });

    test('cannot change, disable or remove another admin or themselves', async () => {
        for (const id of ['adm2', 'adm1']) {
            expect((await request(app).put(`/api/team/${id}/permissions`).send({ role: 'custom', permissions: [] })).status).toBe(403);
            expect((await request(app).patch(`/api/team/${id}/status`).send({ disabled: true })).status).toBe(403);
            expect((await request(app).delete(`/api/team/${id}`)).status).toBe(403);
            expect(rows[id].save).not.toHaveBeenCalled();
        }
    });

    test('cannot reach the owner: the owner is never a row of the team', async () => {
        expect((await request(app).delete('/api/team/owner')).status).toBe(404);
    });
});

describe('an admin the owner has switched off, and other members', () => {
    test.each([
        ['admin with Manage team off', adminMember({ canManageTeam: false })],
        ['editor', editorMember],
    ])('%s is refused on every team action', async (_label, user) => {
        mockActingUser = user;
        expect((await request(app).get('/api/team')).status).toBe(403);
        expect((await request(app).post('/api/team/invite').send({ role: 'custom' })).status).toBe(403);
        expect((await request(app).put('/api/team/cust1/permissions').send({ role: 'custom', permissions: [] })).status).toBe(403);
        expect((await request(app).patch('/api/team/cust1/status').send({ disabled: true })).status).toBe(403);
        expect((await request(app).delete('/api/team/cust1')).status).toBe(403);
        expect(rows.cust1.save).not.toHaveBeenCalled();
    });
});

describe('the owner', () => {
    beforeEach(() => { mockActingUser = owner; });

    test('can switch "Manage team" off for an admin', async () => {
        const res = await request(app).put('/api/team/adm1/permissions').send({ role: 'admin', permissions: [], teamPolicy: { inboxVisibility: 'see_all', canManageTeam: false } });
        expect(res.status).toBe(200);
        expect(rows.adm1.teamPolicy.canManageTeam).toBe(false);
    });

    test('cannot set a made-up role', async () => {
        expect((await request(app).put('/api/team/cust1/permissions').send({ role: 'owner', permissions: [] })).status).toBe(403);
    });

    test('member stats only for someone on this team', async () => {
        User.findByPk.mockResolvedValueOnce({ id: 'stranger', parentUserId: 'other-owner', toJSON() { return this; } });
        expect((await request(app).get('/api/team/stranger/stats')).status).toBe(404);
    });
});
