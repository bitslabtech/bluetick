/**
 * App health monitor (services/health, routes/health). No DB or network: checks are stubbed.
 * Covers: the overall-status rule, secret cleaning, job heartbeats, API metrics, alert debounce,
 * public endpoints never leaking details, admin endpoints refusing non-admins, and /api/health
 * being registered before the middleware that could make it fail (rate limit, setup, maintenance).
 */
const fs = require('fs');
const path = require('path');

let mockUser = { id: 'u1', isAdmin: false };
jest.mock('../middleware/auth', () => (req, res, next) => { req.user = mockUser; next(); });
jest.mock('../middleware/admin', () => (req, res, next) => (req.user && req.user.isAdmin ? next() : res.status(403).json({ msg: 'Access denied' })));
const mockCheckDatabase = jest.fn();
jest.mock('../services/health/checks', () => ({
    CHECKS: [],
    startLoopMonitor: () => {},
    checkDatabase: (...a) => mockCheckDatabase(...a),
}));

const express = require('express');
const request = require('supertest');
const { STATUS, overallStatus, cleanMessage } = require('../services/health/status');
const heartbeat = require('../services/health/heartbeat');
const apiMetrics = require('../services/health/apiMetrics');
const { AlertTracker } = require('../services/health/alerts');
const monitor = require('../services/health/monitor');
const healthRoutes = require('../routes/health');

describe('overall status', () => {
    test('a critical check that is down makes the app down', () => {
        expect(overallStatus([
            { id: 'database', critical: true, status: 'down' },
            { id: 'smtp', status: 'ok' },
        ])).toBe('down');
    });
    test('a non-critical check that is down only degrades', () => {
        expect(overallStatus([
            { id: 'database', critical: true, status: 'ok' },
            { id: 'smtp', status: 'down' },
        ])).toBe('degraded');
    });
    test('not_configured and info-only checks never count', () => {
        expect(overallStatus([
            { id: 'database', critical: true, status: 'ok' },
            { id: 'ai', status: 'not_configured' },
            { id: 'integrations', affectsOverall: false, status: 'degraded' },
        ])).toBe('ok');
    });
});

describe('cleanMessage', () => {
    test('removes credentials, URLs with passwords and long tokens', () => {
        const out = cleanMessage('connect postgres://admin:hunter2@db.internal:5432/app failed; token=abc123 key: demo_value_ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789');
        expect(out).not.toMatch(/hunter2/);
        expect(out).not.toMatch(/abc123/);
        expect(out).not.toMatch(/ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789/);
        expect(out).toMatch(/db\.internal/);
    });
    test('keeps ordinary words like "password authentication failed" readable', () => {
        expect(cleanMessage('password authentication failed for user "bluetick"')).toBe('password authentication failed for user "bluetick"');
        expect(cleanMessage('GEMINI_API_KEY not set')).toBe('GEMINI_API_KEY not set');
        expect(cleanMessage('Authorization: Bearer abc.def')).not.toMatch(/abc\.def/);
    });
    test('trims long messages', () => {
        expect(cleanMessage('x '.repeat(400)).length).toBeLessThanOrEqual(301);
    });
});

describe('job heartbeats', () => {
    beforeEach(() => heartbeat._reset());

    test('a job is ok, then degraded when overdue 2x, then down at 5x', () => {
        const job = heartbeat.register('j', 'Job', 60000);
        const t0 = job.registeredAt;
        expect(heartbeat.evaluate(job, t0 + 60000).status).toBe(STATUS.OK);
        expect(heartbeat.evaluate(job, t0 + 2 * 60000 + 1).status).toBe(STATUS.DEGRADED);
        expect(heartbeat.evaluate(job, t0 + 5 * 60000 + 1).status).toBe(STATUS.DOWN);
    });

    test('a run that throws is recorded and degrades the job until it succeeds', async () => {
        const job = heartbeat.register('j2', 'Job 2', 60000);
        await heartbeat.runTick('j2', async () => { throw new Error('boom'); });
        expect(job.failures).toBe(1);
        expect(job.lastError).toBe('boom');
        expect(heartbeat.evaluate(job).status).toBe(STATUS.DEGRADED);
        await heartbeat.runTick('j2', async () => {});
        expect(job.lastError).toBeNull();
        expect(heartbeat.evaluate(job).status).toBe(STATUS.OK);
        expect(job.runs).toBe(2);
    });
});

describe('API metrics', () => {
    beforeEach(() => apiMetrics._reset());

    test('counts errors, percentiles and failing routes', () => {
        const now = Date.now();
        for (let i = 0; i < 18; i += 1) apiMetrics.record({ route: 'GET /api/contacts', status: 200, ms: 40, now });
        apiMetrics.record({ route: 'POST /api/messages', status: 500, ms: 900, now });
        apiMetrics.record({ route: 'POST /api/messages', status: 500, ms: 900, now });
        const s = apiMetrics.snapshot(5, now);
        expect(s.requests).toBe(20);
        expect(s.errors5xx).toBe(2);
        expect(s.errorRate5xx).toBe(10);
        expect(s.p50Ms).toBe(50);
        expect(s.failing[0]).toMatchObject({ route: 'POST /api/messages', errors5xx: 2 });
    });

    test('ids are replaced in paths so no real ids are stored', () => {
        expect(apiMetrics.normalizePath('/api/contacts/3f2b8c1e-1234-4abc-9def-0123456789ab/notes/42?x=1'))
            .toBe('/api/contacts/:id/notes/:id');
    });
});

describe('alert debounce', () => {
    test('alerts only after 2 bad runs, once per cooldown, then one recovery', () => {
        const t = new AlertTracker({ confirmRuns: 2, cooldownMs: 30 * 60000 });
        let now = 0;
        expect(t.observe('smtp', 'down', now += 60000)).toBeNull();
        const first = t.observe('smtp', 'down', now += 60000);
        expect(first).toMatchObject({ type: 'down', status: 'down' });
        expect(t.observe('smtp', 'down', now += 60000)).toBeNull();
        const rec = t.observe('smtp', 'ok', now += 60000);
        expect(rec).toMatchObject({ type: 'recovered' });
        expect(rec.durationMs).toBe(3 * 60000);
        expect(t.observe('smtp', 'ok', now += 60000)).toBeNull();
        // Fails again within the cooldown: stays quiet (no flapping alerts)
        t.observe('smtp', 'down', now += 60000);
        expect(t.observe('smtp', 'down', now += 60000)).toBeNull();
    });

    test('getting worse (degraded → down) alerts again inside the cooldown', () => {
        const t = new AlertTracker({ confirmRuns: 2, cooldownMs: 30 * 60000 });
        t.observe('db', 'degraded', 1);
        expect(t.observe('db', 'degraded', 2)).toMatchObject({ type: 'down', status: 'degraded' });
        expect(t.observe('db', 'down', 3)).toMatchObject({ type: 'down', status: 'down' });
    });

    test('a single bad run never alerts', () => {
        const t = new AlertTracker();
        expect(t.observe('x', 'down', 1)).toBeNull();
        expect(t.observe('x', 'ok', 2)).toBeNull();
    });
});

describe('monitor', () => {
    test('runs checks, sends incidents through the notifier, and hides secrets', async () => {
        const notified = [];
        let status = 'down';
        monitor._setup({
            checks: [
                { id: 'database', label: 'Database', group: 'core', critical: true, alert: true, intervalMs: 30000, timeoutMs: 1000, run: async () => ({ status, message: 'password=topsecret refused' }) },
                { id: 'slow', label: 'Slow', group: 'external', alert: false, intervalMs: 30000, timeoutMs: 50, run: () => new Promise((r) => setTimeout(() => r({ status: 'ok' }), 500)) },
            ],
            notifier: async (i) => { notified.push(i); },
        });
        await monitor.runCheck('database');
        await monitor.runCheck('database');
        const slow = await monitor.runCheck('slow');
        expect(slow.status).toBe('down');
        expect(slow.message).toMatch(/Timed out/);

        const report = monitor.getReport();
        expect(report.status).toBe('down');
        expect(JSON.stringify(report)).not.toMatch(/topsecret/);
        await new Promise((r) => setImmediate(r));
        expect(notified).toHaveLength(1);
        expect(notified[0]).toMatchObject({ checkId: 'database', type: 'down' });

        status = 'ok';
        await monitor.runCheck('database');
        await new Promise((r) => setImmediate(r));
        expect(notified[1]).toMatchObject({ checkId: 'database', type: 'recovered' });
    });

    test('while the database is down, checks that need it wait and never alert on their own', async () => {
        const notified = [];
        const run = jest.fn(async () => ({ status: 'down', message: 'db error' }));
        monitor._setup({
            checks: [
                { id: 'database', label: 'Database', group: 'core', critical: true, alert: true, intervalMs: 30000, run: async () => ({ status: 'down', message: 'refused' }) },
                { id: 'smtp', label: 'Email', group: 'external', needsDb: true, alert: true, intervalMs: 30000, run },
            ],
            notifier: async (i) => { notified.push(i); },
        });
        for (let i = 0; i < 3; i += 1) { await monitor.runCheck('database'); await monitor.runCheck('smtp'); }
        await new Promise((r) => setImmediate(r));
        expect(run).not.toHaveBeenCalled();
        expect(monitor.getResult('smtp').message).toMatch(/database is down/);
        expect(notified.map((n) => n.checkId)).toEqual(['database']);
    });

    test('a full recheck is throttled to once per 30s', async () => {
        monitor._setup({ checks: [{ id: 'a', label: 'A', group: 'core', intervalMs: 30000, run: async () => ({ status: 'ok' }) }], notifier: async () => {} });
        expect((await monitor.recheck()).results).toHaveLength(1);
        expect((await monitor.recheck()).throttled).toBe(true);
        expect((await monitor.recheck('a')).results).toHaveLength(1);
        expect((await monitor.recheck('nope')).error).toBeTruthy();
    });
});

describe('endpoints', () => {
    const app = express();
    app.use('/api/health', healthRoutes.publicRouter);
    app.use('/api/admin/health', healthRoutes.adminRouter);

    beforeEach(() => {
        healthRoutes.publicRouter._resetReadyCache();
        monitor._setup({
            checks: [{ id: 'smtp', label: 'Email', group: 'external', alert: false, intervalMs: 30000, run: async () => ({ status: 'down', message: 'Login failed for smtp.example.com', details: { host: 'smtp.example.com' } }) }],
            notifier: async () => {},
        });
    });

    test('GET /api/health answers ok without touching the database', async () => {
        const res = await request(app).get('/api/health');
        expect(res.status).toBe(200);
        expect(res.body.status).toBe('ok');
        expect(mockCheckDatabase).not.toHaveBeenCalled();
    });

    test('GET /api/health/ready is 503 when the database is down, and says nothing else', async () => {
        mockCheckDatabase.mockResolvedValueOnce({ status: 'down', message: 'ECONNREFUSED 10.0.0.5:5432' });
        const res = await request(app).get('/api/health/ready');
        expect(res.status).toBe(503);
        expect(res.body).toEqual({ status: 'down' });
    });

    test('GET /api/health/ready is 200 ok with a healthy database, and is cached', async () => {
        mockCheckDatabase.mockResolvedValue({ status: 'ok', latencyMs: 3 });
        const a = await request(app).get('/api/health/ready');
        const b = await request(app).get('/api/health/ready');
        expect(a.status).toBe(200);
        expect(a.body).toEqual({ status: 'ok' });
        expect(b.body).toEqual({ status: 'ok' });
        expect(mockCheckDatabase).toHaveBeenCalledTimes(1);
    });

    test('admin endpoints refuse non-admins', async () => {
        mockUser = { id: 'u1', isAdmin: false };
        expect((await request(app).get('/api/admin/health')).status).toBe(403);
        expect((await request(app).post('/api/admin/health/recheck')).status).toBe(403);
        expect((await request(app).get('/api/admin/health/history')).status).toBe(403);
    });

    test('admins get the full report', async () => {
        mockUser = { id: 'a1', isAdmin: true };
        await monitor.runCheck('smtp');
        const res = await request(app).get('/api/admin/health');
        expect(res.status).toBe(200);
        expect(res.body.status).toBe('degraded');
        expect(res.body.checks[0]).toMatchObject({ id: 'smtp', status: 'down' });
        expect(res.body.instance.pid).toBe(process.pid);
        const sum = await request(app).get('/api/admin/health?summary=1');
        expect(sum.body).toEqual({ status: 'degraded' });
    });
});

test('/api/health is registered before the rate limiter, setup guard and maintenance check', () => {
    const src = fs.readFileSync(path.join(__dirname, '../index.js'), 'utf8');
    const health = src.indexOf("app.use('/api/health', healthRoutes.publicRouter)");
    expect(health).toBeGreaterThan(-1);
    for (const later of ["app.use('/api', globalLimiter)", "app.use('/api', setupGuard)", "app.use('/api', require('./middleware/systemCheck'))"]) {
        const at = src.indexOf(later);
        expect(at).toBeGreaterThan(-1);
        expect(health).toBeLessThan(at);
    }
});
