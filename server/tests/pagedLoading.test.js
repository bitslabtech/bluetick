/** Bounded chat history and batched background jobs (#48). */
const { Op } = require('sequelize');
const { forEachBatch } = require('../utils/forEachBatch');
const { loadHistory, MAX_UNPAGED } = require('../services/chatHistory');

// Minimal in-memory model: understands the where/order/limit shapes used here.
function fakeModel(data) {
    const match = (row, where) => Reflect.ownKeys(where).every((key) => {
        const cond = where[key];
        if (key === Op.and) return cond.every((w) => match(row, w));
        if (cond && typeof cond === 'object' && !(cond instanceof Date)) {
            if (Op.gt in cond) return row[key] > cond[Op.gt];
            if (Op.gte in cond) return row[key] >= cond[Op.gte];
            if (Op.lt in cond) return row[key] < cond[Op.lt];
        }
        return row[key] === cond;
    });
    return {
        calls: [],
        async findAll({ where, order: [[col, dir]], limit }) {
            this.calls.push(limit);
            return data.filter((r) => match(r, where))
                .sort((a, b) => (a[col] > b[col] ? 1 : -1) * (dir === 'DESC' ? -1 : 1))
                .slice(0, limit);
        },
        async findOne({ where }) { return data.find((r) => match(r, where)) || null; },
    };
}

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.parse('2026-12-07T12:00:00Z');
const messages = (n, startMsAgo, stepMs = 1000) => Array.from({ length: n }, (_, i) => {
    const t = new Date(NOW - startMsAgo + i * stepMs);
    return { id: i + 1, conversationId: 'c', timestamp: t, createdAt: t };
});
const conv = { id: 'c', clearedAt: null };

describe('forEachBatch', () => {
    test('visits every row once, in bounded batches, even if the handler changes rows', async () => {
        const data = Array.from({ length: 1201 }, (_, i) => ({ id: i + 1, flag: true }));
        const Model = fakeModel(data);
        const seen = [];
        await forEachBatch(Model, { where: { flag: true } }, async (rows) => {
            rows.forEach((r) => { seen.push(r.id); r.flag = false; });
        });
        expect(seen).toHaveLength(1201);
        expect(new Set(seen).size).toBe(1201);
        expect(Math.max(...Model.calls)).toBe(500);
    });
    test('empty table never calls the handler', async () => {
        const handler = jest.fn();
        await forEachBatch(fakeModel([]), {}, handler);
        expect(handler).not.toHaveBeenCalled();
    });
});

describe('loadHistory', () => {
    test('a busy window returns the newest messages, not the oldest', async () => {
        const { rows, hasMore } = await loadHistory(fakeModel(messages(1500, DAY)), conv, { sinceDays: 30 }, NOW);
        expect(rows).toHaveLength(1000);
        expect(rows[0].id).toBe(501);
        expect(rows[999].id).toBe(1500);
        expect(hasMore).toBe(true);
    });
    test('a quiet chat shows the latest page', async () => {
        const { rows, hasMore } = await loadHistory(fakeModel(messages(80, 90 * DAY)), conv, { sinceDays: 30, limit: 50 }, NOW);
        expect(rows.map((r) => r.id)).toEqual(Array.from({ length: 50 }, (_, i) => i + 31));
        expect(hasMore).toBe(true);
    });
    test('before cursor pages backwards and reports the end', async () => {
        const data = messages(30, DAY);
        const { rows, hasMore } = await loadHistory(fakeModel(data), conv, { before: data[10].timestamp.toISOString(), limit: 50 }, NOW);
        expect(rows).toHaveLength(10);
        expect(hasMore).toBe(false);
    });
    test('cleared messages stay hidden in every mode', async () => {
        const data = messages(20, DAY);
        const cleared = { id: 'c', clearedAt: data[14].createdAt };
        for (const params of [{}, { sinceDays: 30 }, { before: new Date(NOW).toISOString() }]) {
            const { rows, hasMore } = await loadHistory(fakeModel(data), cleared, params, NOW);
            expect(rows.map((r) => r.id)).toEqual([16, 17, 18, 19, 20]);
            expect(hasMore).toBe(false);
        }
    });
    test('no params is capped', async () => {
        const Model = fakeModel(messages(5, DAY));
        await loadHistory(Model, conv, {}, NOW);
        expect(Model.calls).toEqual([MAX_UNPAGED + 1]);
    });
});
