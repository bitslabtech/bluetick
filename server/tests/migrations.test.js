// Migration files: naming, shape, and the baseline's "only on an empty database" rule.
// Needs no database: the baseline test uses a stub. Running the migrations against real Postgres
// copies of production, staging and an empty database was checked by hand (see YOUR_ACTION_ITEMS.md 33).
const fs = require('fs');
const path = require('path');

const dir = path.join(__dirname, '..', 'migrations');
const files = fs.readdirSync(dir).filter((f) => f.endsWith('.js')).sort();

describe('migration files', () => {
    test('are named NNNN-words.js with unique, gap-free numbers', () => {
        expect(files.length).toBeGreaterThanOrEqual(3);
        files.forEach((f, i) => {
            expect(f).toMatch(/^\d{4}-[a-z0-9-]+\.js$/);
            expect(parseInt(f.slice(0, 4), 10)).toBe(i);
        });
    });

    test('each exports an up function', () => {
        for (const f of files) {
            const m = require(path.join(dir, f));
            expect(typeof m.up).toBe('function');
        }
    });

    test('baseline SQL has no session settings or psql commands', () => {
        const sql = fs.readFileSync(path.join(dir, 'sql', '0000-baseline.sql'), 'utf8');
        expect(sql).not.toMatch(/set_config\('search_path'/);
        expect(sql).not.toMatch(/^\\/m);
        expect(sql).not.toMatch(/^SET /m);
        expect(sql).toMatch(/CREATE TABLE public\."Users"/);
    });

    test('migrations/expected-schema.txt includes what the latest migrations add', () => {
        const expected = fs.readFileSync(path.join(dir, 'expected-schema.txt'), 'utf8');
        expect(expected).toMatch(/^table WebhookEvents$/m);
        expect(expected).toMatch(/^column DeviceTokens\.token character varying\(512\) NOT NULL$/m);
        expect(expected).toMatch(/WHERE \("deletedAt" IS NULL\) \[conversations_user_id_phone_number_unique\]$/m);
        for (const name of ['settings_user_id_unique', 'user_addons_user_id_addon_id_unique', 'contacts_user_id_phone_unique']) {
            expect(expected).toContain(`[${name}]`);
        }
    });
});

describe('0003-unique-indexes', () => {
    const m = require(path.join(dir, '0003-unique-indexes.js'));
    const contacts = m.INDEXES.find((i) => i.table === 'Contacts');
    const quiet = { warn: jest.fn() };

    // existing: undefined (no index), true (valid) or false (left invalid by a failed build)
    function stubSequelize({ existing, duplicateGroups = 0, createError } = {}) {
        const queries = [];
        return {
            queries,
            QueryTypes: { SELECT: 'SELECT' },
            query: jest.fn(async (sql) => {
                queries.push(sql);
                if (/FROM pg_class/.test(sql)) return existing === undefined ? [] : [{ valid: existing }];
                if (/HAVING count/.test(sql)) return [{ groups: duplicateGroups }];
                if (/^CREATE UNIQUE INDEX/.test(sql) && createError) throw createError;
                return [[], 0];
            }),
        };
    }

    test('creates the index when there are no duplicates', async () => {
        const sequelize = stubSequelize();
        expect(await m.createUniqueIndexIfClean(sequelize, contacts, quiet)).toBe('created');
        expect(sequelize.queries.at(-1)).toBe(
            'CREATE UNIQUE INDEX CONCURRENTLY IF NOT EXISTS "contacts_user_id_phone_unique" ON "Contacts" ("userId", "phone")');
    });

    test('skips, without failing, when duplicates exist', async () => {
        const sequelize = stubSequelize({ duplicateGroups: 2 });
        expect(await m.createUniqueIndexIfClean(sequelize, contacts, quiet)).toBe('skipped');
        expect(sequelize.queries.some((q) => /CREATE UNIQUE INDEX/.test(q))).toBe(false);
    });

    test('leaves a valid existing index alone', async () => {
        const sequelize = stubSequelize({ existing: true });
        expect(await m.createUniqueIndexIfClean(sequelize, contacts, quiet)).toBe('exists');
        expect(sequelize.queries).toHaveLength(1);
    });

    test('rebuilds an index a failed build left invalid', async () => {
        const sequelize = stubSequelize({ existing: false });
        expect(await m.createUniqueIndexIfClean(sequelize, contacts, quiet)).toBe('created');
        expect(sequelize.queries[1]).toMatch(/^DROP INDEX CONCURRENTLY IF EXISTS "contacts_user_id_phone_unique"/);
    });

    test('drops the half-built index when a duplicate arrives during the build', async () => {
        const sequelize = stubSequelize({ createError: Object.assign(new Error('dup'), { original: { code: '23505' } }) });
        expect(await m.createUniqueIndexIfClean(sequelize, contacts, quiet)).toBe('skipped');
        expect(sequelize.queries.at(-1)).toMatch(/^DROP INDEX CONCURRENTLY IF EXISTS/);
    });

    test('fails start-up on any other error', async () => {
        const sequelize = stubSequelize({ createError: Object.assign(new Error('boom'), { original: { code: '57014' } }) });
        await expect(m.createUniqueIndexIfClean(sequelize, contacts, quiet)).rejects.toThrow('boom');
    });

    test('the conversations index only covers rows not deleted', () => {
        expect(m.INDEXES.find((i) => i.table === 'Conversations').where).toBe('"deletedAt" IS NULL');
    });
});

describe('0000-baseline', () => {
    const baseline = require(path.join(dir, '0000-baseline.js'));

    function stubSequelize(hasUsersTable) {
        const queries = [];
        return {
            queries,
            query: jest.fn(async (sql) => {
                queries.push(sql);
                return [hasUsersTable ? [{ '?column?': 1 }] : []];
            }),
            transaction: jest.fn(async (fn) => fn({})),
        };
    }

    test('leaves an existing database alone', async () => {
        const sequelize = stubSequelize(true);
        await baseline.up({ context: { sequelize } });
        expect(sequelize.transaction).not.toHaveBeenCalled();
        expect(sequelize.queries).toHaveLength(1);
    });

    test('creates the structure on an empty database', async () => {
        const sequelize = stubSequelize(false);
        await baseline.up({ context: { sequelize } });
        expect(sequelize.transaction).toHaveBeenCalledTimes(1);
        expect(sequelize.queries[1]).toMatch(/CREATE TABLE public\."Users"/);
    });
});

describe('migration lock timeout', () => {
    const { isLockTimeout } = require('../utils/migrator');

    test('recognises a lock timeout however Umzug and Sequelize wrap it', () => {
        const pgError = Object.assign(new Error('canceling statement due to lock timeout'), { code: '55P03' });
        const sequelizeError = Object.assign(new Error('canceling statement due to lock timeout'), { original: pgError });
        const umzugError = Object.assign(new Error('Migration 0002-align-with-models.js (up) failed: Original error: canceling statement due to lock timeout'), { cause: sequelizeError });
        expect(isLockTimeout(umzugError)).toBe(true);
        expect(isLockTimeout(sequelizeError)).toBe(true);
        expect(isLockTimeout(pgError)).toBe(true);
    });

    test('does not retry other failures', () => {
        expect(isLockTimeout(new Error('column "x" does not exist'))).toBe(false);
        expect(isLockTimeout(Object.assign(new Error('duplicate key'), { code: '23505' }))).toBe(false);
        expect(isLockTimeout(undefined)).toBe(false);
    });
});

describe('0004-merge-duplicate-conversations', () => {
    const m = require(path.join(dir, '0004-merge-duplicate-conversations.js'));
    const keep = {
        id: 'old', createdAt: '2026-06-20', updatedAt: '2026-06-20', lastMessage: 'old msg', lastMessageAt: '2026-06-20T10:00:00Z',
        lastInboundMessageAt: '2026-06-20T09:00:00Z', unreadCount: 1, labels: ['vip'], notes: 'kept note',
        contactName: 'Asha', assignedTo: null, assignedToName: null,
    };
    const newer = {
        id: 'new', createdAt: '2026-09-04', updatedAt: '2026-09-05', lastMessage: 'new msg', lastMessageAt: '2026-09-04T15:55:49Z',
        lastInboundMessageAt: '2026-09-04T15:00:00Z', unreadCount: 2, labels: ['vip', 'lead'], notes: '  kept note ',
        contactName: 'Other', assignedTo: 'agent-1', assignedToName: 'Agent One',
    };

    test('the kept row takes the latest message, summed unread, all labels and notes once', () => {
        expect(m.mergedFields(keep, [newer])).toEqual({
            lastMessage: 'new msg', lastMessageAt: newer.lastMessageAt, lastInboundMessageAt: newer.lastInboundMessageAt,
            unreadCount: 3, labels: ['vip', 'lead'], notes: 'kept note', contactName: 'Asha',
            assignedTo: 'agent-1', assignedToName: 'Agent One', updatedAt: '2026-09-05',
        });
    });

    test('the kept row keeps its own name and agent, and survives empty or non-array values', () => {
        const k = { ...keep, assignedTo: 'agent-0', assignedToName: 'Agent Zero', labels: null, notes: '', contactName: '' };
        const f = m.mergedFields(k, [{ ...newer, labels: 'oops', notes: null, lastMessageAt: null, unreadCount: null }]);
        expect(f).toMatchObject({ assignedTo: 'agent-0', assignedToName: 'Agent Zero', labels: [], notes: null,
            contactName: 'Other', lastMessage: 'old msg', unreadCount: 1 });
    });

    test('merges first, then builds the unique index', async () => {
        const queries = [];
        const sequelize = {
            QueryTypes: { SELECT: 'SELECT' },
            transaction: async (fn) => fn('tx'),
            query: jest.fn(async (sql, opts = {}) => {
                queries.push(sql.replace(/\s+/g, ' ').trim());
                if (/FOR UPDATE/.test(sql)) return [{ ...keep, userId: 'u', phoneNumber: '91' }, { ...newer, userId: 'u', phoneNumber: '91' }];
                if (/FROM pg_class/.test(sql)) return [];
                if (/HAVING count/.test(sql) && opts.type === 'SELECT') return [{ groups: 0 }];
                return [[], { rowCount: 1 }];
            }),
        };
        const info = jest.spyOn(console, 'info').mockImplementation(() => {});
        await m.up({ context: { sequelize } });
        info.mockRestore();
        const order = ['UPDATE "ChatMessages"', 'UPDATE "Calls"', 'UPDATE "OutboundMessages"', 'UPDATE "Conversations"',
            'DELETE FROM "Conversations"', 'CREATE UNIQUE INDEX CONCURRENTLY IF NOT EXISTS "conversations_user_id_phone_number_unique"'];
        const at = order.map((s) => queries.findIndex((q) => q.startsWith(s)));
        expect(at.every((i) => i >= 0)).toBe(true);
        expect([...at].sort((a, b) => a - b)).toEqual(at);
        expect(queries.find((q) => q.startsWith('DELETE'))).toBe('DELETE FROM "Conversations" WHERE id IN (:otherIds)');
    });
});
