/**
 * Health alerts when the database is stuck (13 Dec 2026 outage): the "Database sessions" verdicts, and the
 * notifier sending before saving, going straight to WhatsApp while the database is down or the usual path fails.
 */
const mockMessenger = { sendAdminAlert: jest.fn(), sendAdminAlertDirect: jest.fn(), refreshAlertRoute: jest.fn() };
jest.mock('../services/systemMessenger', () => mockMessenger);
const mockCreate = jest.fn();
jest.mock('../models/AdminNotification', () => ({ create: (...a) => mockCreate(...a) }));

const { evaluateSessions } = require('../services/health/dbProbe');
const monitor = require('../services/health/monitor');

describe('Database sessions check', () => {
    const H = 3600;
    // The 13 Dec situation: psql idle in transaction for 15 h holds Contacts; the deploy's ALTER waits for it;
    // app queries wait for the ALTER.
    const outage = [
        { pid: 14526, state: 'idle in transaction', app: 'psql', wait: 'Client', xact_sec: 15 * H + 300, state_sec: 15 * H, query_sec: 15 * H, blocked_by: [] },
        { pid: 44331, state: 'active', app: '', wait: 'Lock', xact_sec: 1420, state_sec: 1420, query_sec: 1420, blocked_by: [14526] },
        { pid: 44265, state: 'active', app: '', wait: 'Lock', xact_sec: 1400, state_sec: 1400, query_sec: 1400, blocked_by: [44331] },
        { pid: 44336, state: 'active', app: '', wait: 'Lock', xact_sec: 1400, state_sec: 1400, query_sec: 1400, blocked_by: [44331] },
    ];

    test('queries stuck behind a lock: down, naming the session at the front of the queue', () => {
        const r = evaluateSessions(outage);
        expect(r.status).toBe('down');
        expect(r.message).toMatch(/^3 queries have waited over 30s for a locked table \(longest 23 min\)/);
        expect(r.message).toContain('Held by session 14526 (psql), idle in transaction for 15h 0m');
        expect(r.message).toContain('SELECT pg_terminate_backend(14526)');
        expect(r.details.blockedBy).toEqual([14526]);
    });

    test('a transaction left open for over 15 minutes: needs attention, before anything is stuck', () => {
        const r = evaluateSessions([outage[0]]);
        expect(r.status).toBe('degraded');
        expect(r.message).toMatch(/^session 14526 \(psql\) has left a transaction unfinished for 15h 5m/);
        expect(r.message).toContain('pg_terminate_backend(14526)');
    });

    test('short waits and short transactions are normal', () => {
        const r = evaluateSessions([
            { pid: 1, state: 'idle in transaction', app: '', xact_sec: 20, state_sec: 5, query_sec: 5, blocked_by: [] },
            { pid: 2, state: 'active', app: '', wait: 'Lock', xact_sec: 3, state_sec: 3, query_sec: 3, blocked_by: [1] },
        ]);
        expect(r.status).toBe('ok');
        expect(evaluateSessions([]).status).toBe('ok');
    });

    test('never includes query text', () => {
        const rows = outage.map((r) => ({ ...r, query: "SELECT * FROM \"Contacts\" WHERE phone = '919800000001'" }));
        expect(JSON.stringify(evaluateSessions(rows))).not.toContain('9198');
    });
});

describe('health alert notifier', () => {
    const incident = { checkId: 'database', label: 'Database', type: 'down', status: 'down', message: 'stuck', durationMs: null };

    beforeEach(() => {
        jest.clearAllMocks();
        mockCreate.mockResolvedValue({});
    });

    async function setDatabase(status) {
        monitor._setup({ checks: [{ id: 'database', label: 'Database', run: () => ({ status, message: 'x' }) }] });
        await monitor.runCheck('database');
    }

    test('while the database check is down, the alert goes straight to WhatsApp, before saving', async () => {
        await setDatabase('down');
        const order = [];
        mockMessenger.sendAdminAlertDirect.mockImplementation(async () => { order.push('send'); return true; });
        mockCreate.mockImplementation(async () => { order.push('save'); });
        await monitor.defaultNotifier(incident);
        expect(mockMessenger.sendAdminAlert).not.toHaveBeenCalled();
        expect(mockMessenger.sendAdminAlertDirect).toHaveBeenCalledWith('health_down', expect.stringContaining('Database is DOWN'),
            { check: 'Database', status: 'DOWN', detail: 'stuck' }, { defaultEnabled: true });
        expect(order).toEqual(['send', 'save']);
    });

    test('with the database fine, the usual path is used and nothing is sent twice', async () => {
        await setDatabase('ok');
        mockMessenger.sendAdminAlert.mockResolvedValue(true);
        await monitor.defaultNotifier({ ...incident, checkId: 'api', label: 'API traffic' });
        expect(mockMessenger.sendAdminAlert).toHaveBeenCalledTimes(1);
        expect(mockMessenger.sendAdminAlertDirect).not.toHaveBeenCalled();
    });

    test('when the usual path fails, the alert goes straight to WhatsApp', async () => {
        await setDatabase('ok');
        mockMessenger.sendAdminAlert.mockRejectedValue(new Error('pool timeout'));
        mockMessenger.sendAdminAlertDirect.mockResolvedValue(true);
        await monitor.defaultNotifier({ ...incident, type: 'recovered', status: 'ok', durationMs: 20 * 60 * 1000 });
        expect(mockMessenger.sendAdminAlertDirect).toHaveBeenCalledWith('health_recovered', 'Health: Database RECOVERED after 20 min',
            { check: 'Database', duration: '20 min' }, { defaultEnabled: true });
    });

    test('a save that never finishes does not hold the notifier for ever', async () => {
        jest.useFakeTimers();
        try {
            await setDatabase('down');
            mockMessenger.sendAdminAlertDirect.mockResolvedValue(true);
            mockCreate.mockImplementation(() => new Promise(() => {}));
            const done = monitor.defaultNotifier(incident);
            await jest.advanceTimersByTimeAsync(5000);
            await expect(done).resolves.toBeUndefined();
            expect(mockMessenger.sendAdminAlertDirect).toHaveBeenCalled();
        } finally {
            jest.useRealTimers();
        }
    });
});
