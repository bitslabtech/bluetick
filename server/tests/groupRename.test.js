/**
 * Phase 1 (plan bugs 5.21, 5.5, 5.11), no database:
 *   5.21 renaming a group moves its contacts to the new name in the same transaction
 *        (the SQL itself was checked on real Postgres by hand: order kept, expiry moved, other accounts untouched)
 *   5.5  taking over a chat clears the contact's flow state by contactId
 *   5.11 cart reminders and tag expiry have their own job, outside the linked-admin check
 */
const fs = require('fs');
const path = require('path');
const express = require('express');
const request = require('supertest');

const mockQuery = jest.fn(async () => [[], { rowCount: 2 }]);
const mockFindOne = jest.fn();
jest.mock('../middleware/auth', () => (req, res, next) => { req.user = { id: 'owner-1' }; next(); });
jest.mock('../models/Group', () => ({
    findOne: (...a) => mockFindOne(...a),
    sequelize: { transaction: async (fn) => fn('tx-1') },
}));
jest.mock('../models/Contact', () => ({ getTableName: () => 'Contacts', sequelize: { query: (...a) => mockQuery(...a) } }));
jest.mock('../utils/logger', () => jest.fn());
jest.mock('../utils/planLimits', () => ({}));
jest.mock('../utils/contactTags', () => ({}));

const app = express();
app.use(express.json());
app.use('/api/groups', require('../routes/groups'));

beforeEach(() => jest.clearAllMocks());

const group = (name) => ({ id: 'g1', name, description: '', color: '#000', save: jest.fn() });

test('5.21 a rename moves the contacts, in the same transaction as the group', async () => {
    const g = group('VIP');
    mockFindOne.mockResolvedValue(g);
    const res = await request(app).put('/api/groups/g1').send({ name: 'Gold' });
    expect(res.status).toBe(200);
    expect(g.save).toHaveBeenCalledWith({ transaction: 'tx-1' });
    expect(mockQuery).toHaveBeenCalledTimes(1);
    const [sql, opts] = mockQuery.mock.calls[0];
    expect(sql).toMatch(/UPDATE "Contacts" SET/);
    expect(sql).toMatch(/array_replace\("tags", :from, :to\)/);
    expect(opts).toEqual({ replacements: { userId: 'owner-1', from: 'VIP', to: 'Gold' }, transaction: 'tx-1' });
});

test('5.21 changing only the colour or description leaves contacts alone', async () => {
    mockFindOne.mockResolvedValue(group('VIP'));
    const res = await request(app).put('/api/groups/g1').send({ color: '#f00' });
    expect(res.status).toBe(200);
    expect(mockQuery).not.toHaveBeenCalled();
});

test('5.21 if moving the contacts fails, the rename fails too', async () => {
    mockFindOne.mockResolvedValue(group('VIP'));
    mockQuery.mockRejectedValueOnce(new Error('deadlock detected'));
    const res = await request(app).put('/api/groups/g1').send({ name: 'Gold' });
    expect(res.status).toBe(400);
});

const src = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

test('5.5 bot takeover clears the flow state by contactId, not by columns that do not exist', () => {
    const chat = src('routes/chat.js');
    expect(chat).not.toMatch(/contactWaId:/);
    expect(chat).toMatch(/ContactFlowState\.destroy\(\{ where: \{ contactId: \{ \[Op\.in\]: contacts\.map\(c => c\.id\) \} \} \}\)/);
});

test('5.11 cart reminders and tag expiry run in their own job, before the expiry job and its early returns', () => {
    const sched = src('utils/scheduler.js');
    const cart = sched.indexOf('ABANDONED CART RECOVERY');
    const init = sched.indexOf('function initScheduler');
    expect(cart).toBeGreaterThan(-1);
    expect(cart).toBeLessThan(init); // inside runCartRemindersAndTagExpiry, not the expiry & quota job
    expect(sched).toMatch(/every\('storeCartAndTags', 'Cart reminders & tag expiry', 10 \* 60 \* 1000, runCartRemindersAndTagExpiry\)/);
    expect(sched.split('await pruneExpiredTags()').length).toBe(2); // called once
});
