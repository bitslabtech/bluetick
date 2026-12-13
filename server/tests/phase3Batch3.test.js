// Phase 3 batch 3: background jobs (plan section 4). The quota alerts count usage for all accounts in one
// grouped query per table; the add-on expiry job and the call sweep load less; the call sweep reads the
// database only every 30 s while nothing is ringing.
const fs = require('fs');
const path = require('path');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

describe('quotaUsageFor', () => {
    let models;
    beforeEach(() => {
        jest.resetModules();
        const grouped = (rows) => ({ findAll: jest.fn(async () => rows) });
        models = {
            Message: {},
            MessageLog: grouped([{ userId: 'a', n: '12' }]),
            Contact: grouped([{ userId: 'a', n: '30' }, { userId: 'b', n: '2' }]),
            Template: grouped([{ userId: 'b', n: '4' }]),
            QuickReply: grouped([]),
            Label: grouped([{ userId: 'a', n: '7' }]),
            Group: grouped([]),
            Flow: grouped([{ userId: 'a', n: '1' }]),
            User: grouped([{ parentUserId: 'a', n: '3' }]),
            MediaFile: grouped([{ userId: 'b', n: '1048576' }]),
        };
        for (const [name, m] of Object.entries(models)) jest.doMock(`../models/${name}`, () => m);
    });

    test('one query per table for every account, numbers per account, missing = 0', async () => {
        const { quotaUsageFor } = require('../utils/quotaUsage');
        const range = { startOfMonth: new Date('2026-12-01'), endOfMonth: new Date('2026-12-31') };
        const u = await quotaUsageFor(['a', 'b', 'c', 'a'], range);
        expect(u.get('a')).toMatchObject({ messages: 12, contacts: 30, templates: 0, tags: 7, flows: 1, teamMembers: 3, storageBytes: 0 });
        expect(u.get('b')).toMatchObject({ messages: 0, contacts: 2, templates: 4, storageBytes: 1048576 });
        expect(u.get('c')).toMatchObject({ messages: 0, contacts: 0, groups: 0, quickReplies: 0 });
        for (const name of ['MessageLog', 'Contact', 'Template', 'QuickReply', 'Label', 'Group', 'Flow', 'User', 'MediaFile']) {
            expect(models[name].findAll).toHaveBeenCalledTimes(1);
        }
        const msgQuery = models.MessageLog.findAll.mock.calls[0][0];
        expect(msgQuery.where.createdAt).toBeDefined();
        const byUser = msgQuery.include[0].where.userId;
        expect(Object.getOwnPropertySymbols(byUser).map((k) => byUser[k])[0]).toEqual(['a', 'b', 'c']); // de-duplicated
    });

    test('no accounts, no queries', async () => {
        const { quotaUsageFor } = require('../utils/quotaUsage');
        expect((await quotaUsageFor([], {})).size).toBe(0);
        expect(models.Contact.findAll).not.toHaveBeenCalled();
    });
});

test('expiry & quota job uses the grouped usage and per-run plans, not per-account counts', () => {
    const src = read('utils/scheduler.js');
    expect(src).toMatch(/require\('\.\/quotaUsage'\)\.quotaUsageFor\(activeUsers\.map/);
    expect(src).not.toMatch(/Contact\.count\(\{ where: \{ userId: user\.id \} \}\)/);
    expect(src).not.toMatch(/MessageLog\.count\(/);
    expect(src).not.toMatch(/quotaBytesUsed\(user\.id\)/);
    expect(src).toMatch(/const planDetails = await planFor\(user\);/);
    expect(src).toMatch(/storeById\.has\(order\.storeId\)/);
});

test('add-on expiry loads only the columns it uses', () => {
    const src = read('services/addonOrders.js');
    expect(src.match(/attributes: UA_COLS/g)).toHaveLength(2);
    expect(src.match(/include: \[\{ model: Addon, attributes: ADDON_COLS \}\]/g)).toHaveLength(2);
});

describe('call sweep pacing', () => {
    let Call, CallService;
    beforeEach(() => {
        jest.resetModules();
        Call = { findAll: jest.fn(async () => []) };
        jest.doMock('../models/Call', () => Call);
        for (const m of ['Conversation', 'Settings', 'User', 'Template', 'ChatMessage', 'Addon', 'UserAddon', 'DeviceToken']) {
            jest.doMock(`../models/${m}`, () => ({ findOne: jest.fn(async () => null) }));
        }
        jest.doMock('../utils/metaCalling', () => ({}));
        jest.doMock('../utils/callPush', () => ({}));
        CallService = require('../services/CallService');
    });

    test('idle: reads every 30 s, not every 4 s; a new call wakes it; ringing keeps the 4 s pace', async () => {
        const t0 = 1_000_000;
        expect(await CallService.sweepTick(t0)).toBe(true);          // first tick always reads
        expect(await CallService.sweepTick(t0 + 4000)).toBe(false);  // nothing ringing: skipped
        expect(await CallService.sweepTick(t0 + 29000)).toBe(false);
        expect(await CallService.sweepTick(t0 + 30000)).toBe(true);  // idle re-check
        expect(Call.findAll).toHaveBeenCalledTimes(2);
        expect(Call.findAll.mock.calls[0][0].attributes).toEqual({ exclude: ['sdpOffer'] });

        CallService.wakeSweep();                                       // a call started ringing here
        Call.findAll.mockResolvedValue([{ id: 'c1', userId: 'u1', startedAt: new Date(), ringStage: 2 }]);
        expect(await CallService.sweepTick(t0 + 31000)).toBe(true);
        expect(await CallService.sweepTick(t0 + 35000)).toBe(true);   // still ringing: every tick
        Call.findAll.mockResolvedValue([]);
        expect(await CallService.sweepTick(t0 + 39000)).toBe(true);   // finds it ended
        expect(await CallService.sweepTick(t0 + 43000)).toBe(false);  // idle again
    });
});
