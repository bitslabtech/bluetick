/**
 * "Outgoing WhatsApp messages" health check: bad numbers, Meta's A/B test, Meta's marketing cap and our own
 * admin alerts never trigger it; real sending faults still do.
 * Uses a small in-memory stand-in for OutboundMessage.count, so no database is needed.
 */
const { Op } = require('sequelize');

let mockRows = [];
const matches = (value, cond) => {
    if (cond === null || typeof cond !== 'object') return value === cond;
    return Reflect.ownKeys(cond).every((op) => {
        const c = cond[op];
        if (op === Op.gte) return value >= c;
        if (op === Op.lte) return value <= c;
        // Like SQL: a NULL never matches these
        if (op === Op.ne) return value != null && value !== c;
        if (op === Op.in) return value != null && c.includes(value);
        if (op === Op.notIn) return value != null && !c.includes(value);
        throw new Error(`Operator not supported by the test: ${String(op)}`);
    });
};
jest.mock('../models/OutboundMessage', () => ({
    count: async ({ where }) => mockRows.filter((r) => Object.entries(where).every(([k, c]) => matches(r[k], c))).length,
}));

const { checkOutbound } = require('../services/health/checks');

const MIN = 60 * 1000;
const add = (n, row) => {
    for (let i = 0; i < n; i++) mockRows.push({ source: 'campaign', status: 'delivered', errorCode: null, createdAt: new Date(Date.now() - 10 * MIN), ...row });
};
const fail = (n, errorCode, row = {}) => add(n, { status: 'failed', errorCode, ...row });

beforeEach(() => { mockRows = []; });

describe('outgoing WhatsApp messages check', () => {
    test('the 2026-12-22 false alarm: bad numbers, A/B test and failed admin alerts stay ok', async () => {
        add(65);
        fail(12, '131026'); fail(3, '130472');
        fail(2, '131047', { source: 'platform_alert' });
        const r = await checkOutbound();
        expect(r.status).toBe('ok');
        expect(r.details).toMatchObject({ attemptedLastHour: 80, failedLastHour: 15, badNumbersOrMetaLimits: 15, sendingFaults: 0, faultRate: 0, adminAlertsFailed: 2 });
        expect(r.message).toContain('15 not delivered (bad number or Meta limit)');
    });

    test('a list of only bad numbers stays ok', async () => {
        fail(100, '131026');
        expect((await checkOutbound()).status).toBe('ok');
    });

    test('the marketing cap stays ok', async () => {
        add(30); fail(30, '131049');
        expect((await checkOutbound()).status).toBe('ok');
    });

    test.each([['expired token', '190'], ['template error', '132012'], ['network', 'NETWORK'], ['spam limit', '131048'], ['no code', null]])(
        'a real fault still needs attention: %s', async (_name, code) => {
            add(30); fail(10, code);
            const r = await checkOutbound();
            expect(r.status).toBe('degraded');
            expect(r.message).toBe('25% of WhatsApp messages failed (1 hour)');
        });

    test('mostly real faults is down', async () => {
        add(10); fail(20, '190');
        expect((await checkOutbound()).status).toBe('down');
    });

    test('bad numbers do not hide real faults', async () => {
        add(20); fail(10, '190'); fail(200, '131026');
        const r = await checkOutbound();
        expect(r.status).toBe('degraded');
        expect(r.details.faultRate).toBe(33.3);
    });

    test('other platform messages (OTPs) still count', async () => {
        add(20); fail(10, '190', { source: 'platform_otp' });
        expect((await checkOutbound()).status).toBe('degraded');
    });

    test('too few messages, or failures older than an hour, stay ok', async () => {
        add(5); fail(10, '190');
        fail(50, '190', { createdAt: new Date(Date.now() - 90 * MIN) });
        expect((await checkOutbound()).status).toBe('ok');
    });

    test('messages stuck in the queue still need attention', async () => {
        add(51, { status: 'queued', createdAt: new Date(Date.now() - 20 * MIN) });
        const r = await checkOutbound();
        expect(r.status).toBe('degraded');
        expect(r.message).toContain('51 messages queued');
    });
});
