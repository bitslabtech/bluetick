// Phase 3 batch 1: the sign-in check reads a narrow, briefly cached user row (plan 3.1), and the
// monthly message counter only counts the ledger when its row is missing (plan 3.4).

describe('authUserCache (plan 3.1)', () => {
    let User, hooks, cache;
    beforeEach(() => {
        jest.resetModules();
        process.env.AUTH_USER_CACHE_MS = '5000';
        hooks = {};
        jest.doMock('../models/User', () => ({
            findByPk: jest.fn(async (id) => (id === 'missing' ? null : { id, status: 'active', planId: 'p1', teamPermissions: { a: 1 } })),
            addHook: jest.fn((type, name, fn) => { hooks[type] = fn; }),
        }));
        User = require('../models/User');
        cache = require('../utils/authUserCache');
    });
    afterAll(() => { delete process.env.AUTH_USER_CACHE_MS; });

    test('loads only the listed columns, once per TTL', async () => {
        const a = await cache.getAuthUser('u1');
        const b = await cache.getAuthUser('u1');
        expect(a).toEqual(b);
        expect(User.findByPk).toHaveBeenCalledTimes(1);
        expect(User.findByPk.mock.calls[0][1].attributes).toEqual(cache.AUTH_USER_ATTRIBUTES);
        for (const col of ['status', 'sessionsRevokedAt', 'deletionScheduledFor', 'isAdmin', 'parentUserId', 'teamMemberDisabled', 'planId', 'plan', 'planStatus', 'planExpiry', 'company', 'name']) {
            expect(cache.AUTH_USER_ATTRIBUTES).toContain(col);
        }
    });

    test('a change to the user clears it at once (save, bulk update, after commit)', async () => {
        await cache.getAuthUser('u1');
        hooks.afterSave({ id: 'u1' }, {});
        await cache.getAuthUser('u1');
        expect(User.findByPk).toHaveBeenCalledTimes(2);
        hooks.afterBulkUpdate({ where: {} });
        await cache.getAuthUser('u1');
        expect(User.findByPk).toHaveBeenCalledTimes(3);
        let commitFn;
        hooks.afterUpdate({ id: 'u1' }, { transaction: { afterCommit: (fn) => { commitFn = fn; } } });
        await cache.getAuthUser('u1'); // re-cached between the hook and the commit
        commitFn();
        await cache.getAuthUser('u1');
        expect(User.findByPk).toHaveBeenCalledTimes(5);
    });

    test('callers get copies, and a missing user is null', async () => {
        const a = await cache.getAuthUser('u1');
        a.teamPermissions.a = 99; a.status = 'x';
        const b = await cache.getAuthUser('u1');
        expect(b.status).toBe('active');
        expect(b.teamPermissions.a).toBe(1);
        expect(await cache.getAuthUser('missing')).toBeNull();
    });

    test('off when the TTL is 0', async () => {
        process.env.AUTH_USER_CACHE_MS = '0';
        await cache.getAuthUser('u1');
        await cache.getAuthUser('u1');
        expect(User.findByPk).toHaveBeenCalledTimes(2);
    });

    test('the sign-in check uses it for the user and the owner', () => {
        const src = require('fs').readFileSync(require('path').join(__dirname, '../middleware/auth.js'), 'utf8');
        expect(src).toMatch(/getAuthUser\(req\.user\.id\)/);
        expect(src).toMatch(/getAuthUser\(dbUser\.parentUserId\)/);
        expect(src).not.toMatch(/User\.findByPk/);
    });
});

describe('allowance counter (plan 3.4)', () => {
    let a, query, state;
    const isSeed = (sql) => /COUNT\(\*\) FROM "OutboundMessages"/.test(sql);
    beforeEach(() => {
        jest.resetModules();
        state = { row: null, limit: 100, seed: 3 };
        query = jest.fn(async (sql) => {
            if (/^\s*INSERT INTO "OutboundUsages"/.test(sql)) { if (state.row === null) state.row = state.seed; return []; }
            if (/UPDATE "OutboundUsages" SET "used" = "used" \+ 1/.test(sql)) {
                if (state.row === null || (state.limit >= 0 && state.row >= state.limit)) return [];
                state.row += 1; return [{ used: state.row }];
            }
            if (/SELECT "used" FROM "OutboundUsages"/.test(sql)) return state.row === null ? [] : [{ used: state.row }];
            throw new Error('unexpected SQL: ' + sql);
        });
        jest.doMock('../config/database', () => ({ sequelize: { query } }));
        jest.doMock('../services/outbound/time', () => ({ getAccountTimezone: async () => 'UTC', periodKey: () => '2026-12' }));
        jest.doMock('../utils/planLimits', () => ({ getUserPlanLimits: async () => ({ messageLimit: state.limit }) }));
        a = require('../services/outbound/allowance');
    });

    test('first send of the month seeds from the ledger, later sends do not count it again', async () => {
        expect(await a.reserve('o1')).toMatchObject({ ok: true, used: 4 });
        expect(query.mock.calls.filter(([s]) => isSeed(s))).toHaveLength(1);
        query.mockClear();
        expect(await a.reserve('o1')).toMatchObject({ ok: true, used: 5 });
        expect(await a.getUsed('o1')).toBe(5);
        expect(query.mock.calls.filter(([s]) => isSeed(s))).toHaveLength(0);
    });

    test('at the limit: refused with the current count, no seed', async () => {
        state.row = 5; state.limit = 5;
        expect(await a.reserve('o1')).toEqual({ ok: false, period: '2026-12', used: 5, limit: 5 });
        expect(query.mock.calls.filter(([s]) => isSeed(s))).toHaveLength(0);
    });

    test('a new month already over the limit from the ledger is refused', async () => {
        state.limit = 3; state.seed = 3;
        expect(await a.reserve('o1')).toMatchObject({ ok: false, used: 3 });
    });

    test('getUsed with no row seeds it', async () => {
        expect(await a.getUsed('o1')).toBe(3);
        expect(query.mock.calls.filter(([s]) => isSeed(s))).toHaveLength(1);
    });
});
