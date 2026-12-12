// Health endpoints.
//
// Public (no login; for Railway, Docker and uptime monitors). They only ever answer ok / degraded / down
// ("degraded" is shown to people as "Needs attention"):
//   GET /api/health        liveness: the process is up. Never touches the DB.
//   GET /api/health/ready  readiness: 200 ok|degraded, 503 down. Based on the database (and Redis). Cached 10s.
//
// Superadmin only (full report for the health page):
//   GET  /api/admin/health                 latest results of every check, API metrics, incidents
//   GET  /api/admin/health?summary=1       just { status } for the header dot
//   POST /api/admin/health/recheck[?check=id]
//   GET  /api/admin/health/history?hours=24

const express = require('express');
const auth = require('../middleware/auth');
const admin = require('../middleware/admin');
const monitor = require('../services/health/monitor');
const { STATUS } = require('../services/health/status');

// ── Public ──────────────────────────────────────────────────────────────────
const publicRouter = express.Router();

publicRouter.get('/', (req, res) => {
    res.set('Cache-Control', 'no-store');
    res.status(200).json({ status: 'ok', timestamp: new Date().toISOString() });
});

const READY_CACHE_MS = 10 * 1000;
let readyCache = { at: 0, status: null, pending: null };

async function computeReady() {
    const { checkDatabase } = require('../services/health/checks');
    let db;
    try {
        db = await Promise.race([
            checkDatabase(),
            new Promise((_, rej) => { const t = setTimeout(() => rej(new Error('timeout')), 3000); t.unref?.(); }),
        ]);
    } catch {
        return STATUS.DOWN;
    }
    if (db.status === STATUS.DOWN) return STATUS.DOWN;
    const redis = monitor.getResult('redis');
    if (db.status === STATUS.DEGRADED || (redis && redis.status === STATUS.DEGRADED)) return STATUS.DEGRADED;
    return STATUS.OK;
}

publicRouter.get('/ready', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const now = Date.now();
    if (!readyCache.status || now - readyCache.at > READY_CACHE_MS) {
        if (!readyCache.pending) {
            readyCache.pending = computeReady()
                .then((status) => { readyCache = { at: Date.now(), status, pending: null }; })
                .catch(() => { readyCache = { at: Date.now(), status: STATUS.DOWN, pending: null }; });
        }
        await readyCache.pending;
    }
    const status = readyCache.status;
    res.status(status === STATUS.DOWN ? 503 : 200).json({ status });
});

publicRouter._resetReadyCache = () => { readyCache = { at: 0, status: null, pending: null }; };

// ── Superadmin ──────────────────────────────────────────────────────────────
const adminRouter = express.Router();
adminRouter.use(auth, admin);

adminRouter.get('/', (req, res) => {
    res.set('Cache-Control', 'no-store');
    if (req.query.summary) return res.json({ status: monitor.getStatus() });
    res.json(monitor.getReport());
});

adminRouter.post('/recheck', async (req, res) => {
    try {
        const id = typeof req.query.check === 'string' ? req.query.check : undefined;
        const out = await monitor.recheck(id);
        if (out.error) return res.status(400).json({ error: out.error });
        if (out.throttled) return res.status(429).json({ error: `Please wait ${out.retryInSec}s before checking everything again.`, retryInSec: out.retryInSec });
        res.json({ results: out.results, status: monitor.getStatus() });
    } catch (err) {
        console.error('[HEALTH] Recheck failed:', err.message);
        res.status(500).json({ error: 'Recheck failed' });
    }
});

adminRouter.get('/history', (req, res) => {
    const hours = parseInt(req.query.hours, 10) || 24;
    res.json({ points: monitor.getHistory(hours) });
});

module.exports = { publicRouter, adminRouter };
