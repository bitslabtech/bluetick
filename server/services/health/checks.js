// Every health check the monitor runs. Each returns { status, message, latencyMs?, details? }.
// Checks must never return secrets: no tokens, keys, passwords, connection strings or env values.
// Models and services are required lazily so this file can be loaded (and tested) without a DB.

const os = require('os');
const fs = require('fs');
const path = require('path');
const v8 = require('v8');
const { monitorEventLoopDelay } = require('perf_hooks');
const { STATUS } = require('./status');
const heartbeat = require('./heartbeat');
const apiMetrics = require('./apiMetrics');
const { getRedisClients } = require('./redisRegistry');

const SEC = 1000;
const MIN = 60 * SEC;

const ok = (message, extra = {}) => ({ status: STATUS.OK, message, ...extra });
const degraded = (message, extra = {}) => ({ status: STATUS.DEGRADED, message, ...extra });
const down = (message, extra = {}) => ({ status: STATUS.DOWN, message, ...extra });
const notConfigured = (message, extra = {}) => ({ status: STATUS.NOT_CONFIGURED, message, ...extra });

const timed = async (fn) => { const t = Date.now(); const v = await fn(); return [v, Date.now() - t]; };

function axios() { return require('axios'); }

// ── Core ────────────────────────────────────────────────────────────────────

const withTimeout = (promise, ms, what) => {
    let timer;
    return Promise.race([
        promise,
        new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(`${what} did not answer within ${ms / 1000}s`)), ms); timer.unref?.(); }),
    ]).finally(() => clearTimeout(timer));
};

// Asks twice at once: through the app's own connection pool, and on a separate connection. That tells
// "the database is unreachable" apart from "the database answers, but the app's queries are stuck".
async function checkDatabase() {
    const { sequelize } = require('../../config/database');
    const { withProbeClient } = require('./dbProbe');
    const settle = (p) => p.then((ms) => ({ ok: true, ms }), (err) => ({ ok: false, err }));
    const [app, probe] = await Promise.all([
        settle(timed(() => withTimeout(sequelize.query('SELECT 1'), 2000, 'The app connection')).then(([, ms]) => ms)),
        settle(timed(() => withProbeClient((c) => c.query('SELECT 1'), { timeoutMs: 2000 })).then(([, ms]) => ms)),
    ]);
    const pool = sequelize.connectionManager && sequelize.connectionManager.pool;
    const details = pool ? {
        poolSize: pool.size, poolMax: pool.maxSize, inUse: pool.using, idle: pool.available, waiting: pool.waiting,
    } : {};
    if (!app.ok && !probe.ok) throw app.err;
    if (!app.ok) {
        return down(`The database answers, but the app's queries are stuck (${details.waiting || 0} waiting for a connection). `
            + '"Database sessions" shows what is holding them.', { details });
    }
    if (!probe.ok) {
        details.separateConnection = probe.err.message;
        return degraded(`App queries work, but a separate connection could not be opened (${probe.err.message})`, { latencyMs: app.ms, details });
    }
    if (details.waiting > 0) return degraded(`Connections are waiting for the pool (${details.waiting})`, { latencyMs: app.ms, details });
    if (app.ms > 500) return degraded(`Slow response (${app.ms}ms)`, { latencyMs: app.ms, details });
    return ok('Connected', { latencyMs: app.ms, details });
}

// Unfinished transactions left open, and queries waiting for a locked table, with the session to blame.
async function checkDbSessions() {
    const { withProbeClient, evaluateSessions, SESSIONS_SQL } = require('./dbProbe');
    let rows;
    try {
        ({ rows } = await withProbeClient((c) => c.query(SESSIONS_SQL)));
    } catch (err) {
        // The database check reports an unreachable database; this one stays quiet rather than alert twice.
        return notConfigured(`Not checked: ${err.message}`);
    }
    return evaluateSessions(rows);
}

async function checkRedis() {
    if (!process.env.REDIS_URL) return notConfigured('REDIS_URL not set; limits and OTPs are kept in memory');
    const clients = getRedisClients();
    if (!clients.length) return notConfigured('No Redis clients started');
    const details = {};
    let worstMs = 0;
    const problems = [];
    for (const { name, client } of clients) {
        if (client.status !== 'ready') {
            details[name] = client.status;
            problems.push(name);
            continue;
        }
        try {
            const [, ms] = await timed(() => Promise.race([
                client.ping(),
                new Promise((_, rej) => setTimeout(() => rej(new Error('ping timed out')), 2000).unref()),
            ]));
            details[name] = `ready (${ms}ms)`;
            worstMs = Math.max(worstMs, ms);
        } catch (e) {
            details[name] = 'ping failed';
            problems.push(name);
        }
    }
    // The app falls back to memory when Redis is unreachable, so Redis trouble is never "down".
    if (problems.length) return degraded(`Not connected: ${problems.join(', ')} (using in-memory fallback)`, { latencyMs: worstMs, details });
    if (worstMs > 200) return degraded(`Slow response (${worstMs}ms)`, { latencyMs: worstMs, details });
    return ok(`${clients.length} client(s) connected`, { latencyMs: worstMs, details });
}

// ── Server process ──────────────────────────────────────────────────────────

let loopHistogram = null;
function startLoopMonitor() {
    if (loopHistogram) return;
    loopHistogram = monitorEventLoopDelay({ resolution: 20 });
    loopHistogram.enable();
}

async function checkEventLoop() {
    startLoopMonitor();
    const p99 = Math.round(loopHistogram.percentile(99) / 1e6);
    const max = Math.round(loopHistogram.max / 1e6);
    const mean = Math.round(loopHistogram.mean / 1e6);
    loopHistogram.reset();
    const details = { p99Ms: p99, maxMs: max, meanMs: mean };
    if (p99 > 1000) return down(`Event loop blocked (p99 ${p99}ms)`, { latencyMs: p99, details });
    if (p99 > 200) return degraded(`Event loop lag (p99 ${p99}ms)`, { latencyMs: p99, details });
    return ok(`p99 ${p99}ms`, { latencyMs: p99, details });
}

async function checkMemory() {
    const mem = process.memoryUsage();
    const limit = v8.getHeapStatistics().heap_size_limit;
    const pct = Math.round((mem.heapUsed / limit) * 100);
    const mb = (n) => Math.round(n / 1048576);
    const details = { heapUsedMb: mb(mem.heapUsed), heapLimitMb: mb(limit), rssMb: mb(mem.rss), heapPercent: pct };
    if (pct > 85) return degraded(`Heap ${pct}% of limit`, { details });
    return ok(`Heap ${pct}% · RSS ${details.rssMb}MB`, { details });
}

async function checkDisk() {
    const dirs = {
        uploads: path.join(__dirname, '../../public/uploads'),
        logs: process.env.LOG_DIR || path.join(__dirname, '../../logs'),
    };
    const details = {};
    const problems = [];
    for (const [name, dir] of Object.entries(dirs)) {
        try {
            await fs.promises.mkdir(dir, { recursive: true });
            const probe = path.join(dir, `.health-${process.pid}`);
            await fs.promises.writeFile(probe, 'ok');
            await fs.promises.unlink(probe);
            details[`${name}Writable`] = true;
        } catch {
            details[`${name}Writable`] = false;
            problems.push(`${name} folder is not writable`);
        }
    }
    try {
        const st = await fs.promises.statfs(dirs.uploads);
        const free = st.bavail * st.bsize;
        const total = st.blocks * st.bsize;
        const freePct = total ? Math.round((free / total) * 100) : null;
        details.freeGb = Math.round((free / 1073741824) * 10) / 10;
        details.freePercent = freePct;
        if (freePct !== null && (freePct < 10 || free < 1073741824)) problems.push(`Low disk space (${details.freeGb}GB, ${freePct}% free)`);
    } catch { /* statfs not supported here: skip the space check */ }
    if (problems.length) return degraded(problems.join('; '), { details });
    return ok(details.freePercent !== undefined ? `${details.freePercent}% free` : 'Writable', { details });
}

// ── API traffic ─────────────────────────────────────────────────────────────

async function checkApiTraffic() {
    const s5 = apiMetrics.snapshot(5);
    const details = { last5min: { requests: s5.requests, errors5xx: s5.errors5xx, errorRate5xx: s5.errorRate5xx, p95Ms: s5.p95Ms } };
    if (s5.requests >= 20 && s5.errorRate5xx > 20) return down(`${s5.errorRate5xx}% of requests failing (5 min)`, { details });
    if (s5.requests >= 20 && s5.errorRate5xx > 2) return degraded(`${s5.errorRate5xx}% server errors (5 min)`, { details });
    if (s5.requests >= 20 && s5.p95Ms > 2000) return degraded(`Slow responses (p95 ${s5.p95Ms}ms)`, { details });
    return ok(`${s5.requests} requests · ${s5.errorRate5xx}% errors (5 min)`, { details });
}

// ── Background jobs ─────────────────────────────────────────────────────────

async function checkJobs() {
    const jobs = heartbeat.getJobs();
    if (!jobs.length) return degraded('Scheduler has not started');
    const now = Date.now();
    let status = STATUS.OK;
    const bad = [];
    const details = jobs.map((j) => {
        const e = heartbeat.evaluate(j, now);
        if (e.status === STATUS.DOWN) status = STATUS.DOWN;
        else if (e.status === STATUS.DEGRADED && status !== STATUS.DOWN) status = STATUS.DEGRADED;
        if (e.status !== STATUS.OK) bad.push(`${j.label} ${e.reason}`);
        return {
            name: j.name, label: j.label, intervalMs: j.intervalMs, status: e.status,
            lastRunAt: j.lastRunAt, lastDurationMs: j.lastDurationMs, running: j.running,
            runs: j.runs, failures: j.failures,
            lastError: j.lastError ? require('./status').cleanMessage(j.lastError) : null,
        };
    });
    const message = bad.length ? bad.join('; ') : `All ${jobs.length} jobs on schedule`;
    return { status, message, details: { jobs: details } };
}

// ── Queues / backlogs ───────────────────────────────────────────────────────

async function checkWebhookInbox() {
    const { Op } = require('sequelize');
    const WebhookEvent = require('../../models/WebhookEvent');
    const pending = await WebhookEvent.count({ where: { status: 'PENDING' } });
    const oldest = pending ? await WebhookEvent.min('createdAt', { where: { status: 'PENDING' } }) : null;
    const failed24h = await WebhookEvent.count({ where: { status: 'FAILED', updatedAt: { [Op.gte]: new Date(Date.now() - 24 * 3600 * SEC) } } });
    const oldestAgeSec = oldest ? Math.round((Date.now() - new Date(oldest).getTime()) / SEC) : 0;
    const details = { pending, oldestAgeSec, failedLast24h: failed24h };
    if (oldestAgeSec > 30 * 60) return down(`Incoming WhatsApp events stuck for ${Math.round(oldestAgeSec / 60)} min`, { details });
    if (oldestAgeSec > 5 * 60 || pending > 500) return degraded(`${pending} pending, oldest ${Math.round(oldestAgeSec / 60)} min`, { details });
    return ok(`${pending} pending`, { details });
}

// Failures caused by the recipient or by Meta's own limits, not by a fault in the app or an account:
// number not on WhatsApp, Meta A/B test, marketing frequency cap. Shown in the details, never alerted on.
const EXPECTED_FAILURE_CODES = ['131026', '130472', '131049'];

// Alerts on the share of messages that failed for a reason someone can fix (expired token, template error,
// network, account restricted...). Admin alerts are left out of the rate, so an alert that fails to send
// can't keep its own alarm on; their failures are in the details.
async function checkOutbound() {
    const { Op } = require('sequelize');
    const OutboundMessage = require('../../models/OutboundMessage');
    const lastHour = { [Op.gte]: new Date(Date.now() - 60 * MIN) };
    const customer = { createdAt: lastHour, source: { [Op.ne]: 'platform_alert' } };
    const [attempted, failed, expected, adminAlertsFailed, stuckQueued] = await Promise.all([
        OutboundMessage.count({ where: { ...customer, status: { [Op.notIn]: ['retried', 'blocked'] } } }),
        OutboundMessage.count({ where: { ...customer, status: 'failed' } }),
        OutboundMessage.count({ where: { ...customer, status: 'failed', errorCode: { [Op.in]: EXPECTED_FAILURE_CODES } } }),
        OutboundMessage.count({ where: { createdAt: lastHour, source: 'platform_alert', status: 'failed' } }),
        OutboundMessage.count({ where: { status: 'queued', createdAt: { [Op.lte]: new Date(Date.now() - 15 * MIN), [Op.gte]: new Date(Date.now() - 24 * 60 * MIN) } } }),
    ]);
    const faults = Math.max(0, failed - expected);
    const total = Math.max(0, attempted - expected); // messages that could have been delivered
    const rate = total ? Math.round((faults / total) * 1000) / 10 : 0;
    const details = {
        attemptedLastHour: attempted, failedLastHour: failed, badNumbersOrMetaLimits: expected,
        sendingFaults: faults, faultRate: rate, adminAlertsFailed, queuedOver15Min: stuckQueued,
    };
    if (total >= 20 && rate > 50) return down(`${rate}% of WhatsApp messages failed (1 hour)`, { details });
    if (total >= 20 && rate > 20) return degraded(`${rate}% of WhatsApp messages failed (1 hour)`, { details });
    if (stuckQueued > 50) return degraded(`${stuckQueued} messages queued for over 15 min`, { details });
    const note = expected ? ` · ${expected} not delivered (bad number or Meta limit)` : '';
    return ok(`${attempted} attempted · ${rate}% failed (1 hour)${note}`, { details });
}

async function checkCampaigns() {
    const { Op } = require('sequelize');
    const Message = require('../../models/Message');
    const late = await Message.count({ where: { status: 'SCHEDULED', scheduledFor: { [Op.lte]: new Date(Date.now() - 5 * MIN) } } });
    const stuck = await Message.count({ where: { status: 'SENDING', updatedAt: { [Op.lte]: new Date(Date.now() - 2 * 60 * MIN) } } });
    const details = { lateScheduled: late, sendingOver2h: stuck };
    if (late || stuck) {
        const parts = [];
        if (late) parts.push(`${late} scheduled campaign(s) more than 5 min late`);
        if (stuck) parts.push(`${stuck} campaign(s) sending for over 2 hours`);
        return degraded(parts.join('; '), { details });
    }
    return ok('No late or stuck campaigns', { details });
}

// ── External services ───────────────────────────────────────────────────────

async function checkWhatsApp() {
    const SystemConfig = require('../../models/SystemConfig');
    const Settings = require('../../models/Settings');
    const { GRAPH_URL } = require('../../config/metaGraph');
    const config = await SystemConfig.getCachedConfig();
    const adminId = config?.settings?.linkedAdminUserId;
    if (!adminId) return notConfigured('No platform WhatsApp account linked');
    const s = await require('../outbound/credentials').resolveSendSettings(adminId); // WhatsappAccounts (Phase 5a.2)
    if (!s || !s.metaPhoneNumberId || !s.metaAccessToken) return notConfigured('Platform WhatsApp number is not connected');

    const fields = 'display_phone_number,verified_name,quality_rating,messaging_limit_tier,status';
    const t = Date.now();
    const res = await axios().get(`${GRAPH_URL}/${encodeURIComponent(s.metaPhoneNumberId)}`, {
        params: { fields },
        headers: { Authorization: `Bearer ${s.metaAccessToken}` },
        timeout: 5000,
        validateStatus: () => true,
    });
    const ms = Date.now() - t;
    if (res.status !== 200) {
        const err = res.data?.error || {};
        const tokenProblem = err.code === 190 || res.status === 401;
        return down(tokenProblem ? 'Access token is invalid or expired' : `Meta API error ${res.status}: ${err.message || 'unknown'}`, { latencyMs: ms });
    }
    const d = res.data || {};
    const details = {
        number: d.display_phone_number, name: d.verified_name,
        quality: d.quality_rating, tier: d.messaging_limit_tier, numberStatus: d.status,
    };
    if (d.quality_rating === 'RED') return degraded('Number quality rating is RED', { latencyMs: ms, details });
    if (d.status && !['CONNECTED', 'MIGRATED'].includes(d.status)) return degraded(`Number status is ${d.status}`, { latencyMs: ms, details });
    return ok(`${d.display_phone_number || 'Connected'} · quality ${d.quality_rating || 'n/a'}`, { latencyMs: ms, details });
}

async function checkPayment() {
    const PaymentService = require('../PaymentService');
    let gw;
    try { gw = await PaymentService.getActiveGateway(); } catch { return notConfigured('No payment gateway enabled'); }
    const { name, config } = gw;
    const details = { gateway: name };
    const t = Date.now();
    let res;
    if (name === 'razorpay') {
        res = await axios().get('https://api.razorpay.com/v1/orders', {
            params: { count: 1 }, auth: { username: config.keyId, password: config.keySecret },
            timeout: 5000, validateStatus: () => true,
        });
    } else if (name === 'stripe') {
        res = await axios().get('https://api.stripe.com/v1/balance', {
            headers: { Authorization: `Bearer ${config.secretKey}` }, timeout: 5000, validateStatus: () => true,
        });
    } else {
        // PhonePe and Cashfree have no free authenticated ping: check that their API answers at all.
        const host = name === 'phonepe' ? 'https://api.phonepe.com' : 'https://api.cashfree.com';
        res = await axios().head(host, { timeout: 5000, validateStatus: () => true });
        const ms = Date.now() - t;
        return ok(`${name} reachable (credentials not tested)`, { latencyMs: ms, details });
    }
    const ms = Date.now() - t;
    if (res.status === 401 || res.status === 403) return down(`${name}: keys rejected (${res.status})`, { latencyMs: ms, details });
    if (res.status >= 500) return down(`${name}: API error ${res.status}`, { latencyMs: ms, details });
    if (res.status !== 200) return degraded(`${name}: unexpected answer ${res.status}`, { latencyMs: ms, details });
    return ok(`${name} connected`, { latencyMs: ms, details });
}

async function checkSmtp() {
    const { getPlatformSettings } = require('../../utils/platformAccount');
    const s = await getPlatformSettings();
    const c = s?.smtpConfig || {};
    if (!c.host) return notConfigured('SMTP is not set up');
    const nodemailer = require('nodemailer');
    const transporter = nodemailer.createTransport({
        host: c.host, port: c.port, secure: c.secure,
        auth: c.user ? { user: c.user, pass: c.pass } : undefined,
        connectionTimeout: 5000, greetingTimeout: 5000, socketTimeout: 5000,
    });
    try {
        const [, ms] = await timed(() => transporter.verify());
        return ok(`${c.host} accepted login`, { latencyMs: ms, details: { host: c.host, port: c.port } });
    } finally {
        transporter.close();
    }
}

async function checkStorage() {
    const SystemConfig = require('../../models/SystemConfig');
    const config = await SystemConfig.getCachedConfig();
    const st = config?.settings?.storage || { type: 'local' };
    if (st.type === 's3' || st.type === 'r2') {
        const { S3Client, HeadBucketCommand } = require('@aws-sdk/client-s3');
        const c = st.type === 's3' ? st.s3 : st.r2;
        if (!c || !c.bucket || !c.accessKeyId) return degraded(`${st.type.toUpperCase()} is selected but not fully configured`);
        let endpoint;
        if (st.type === 'r2') endpoint = `https://${c.accountId}.r2.cloudflarestorage.com`;
        else if (c.endpoint) endpoint = c.endpoint.startsWith('http') ? c.endpoint : `https://${c.endpoint}`;
        const client = new S3Client({
            region: st.type === 'r2' ? 'auto' : (c.region || 'us-east-1'),
            credentials: { accessKeyId: c.accessKeyId, secretAccessKey: c.secretAccessKey },
            endpoint, forcePathStyle: st.type === 'r2' || !!endpoint,
        });
        try {
            const [, ms] = await timed(() => client.send(new HeadBucketCommand({ Bucket: c.bucket }), { abortSignal: AbortSignal.timeout(5000) }));
            return ok(`${st.type.toUpperCase()} bucket reachable`, { latencyMs: ms, details: { type: st.type, bucket: c.bucket } });
        } finally {
            client.destroy();
        }
    }
    const dir = path.join(__dirname, '../../public/uploads');
    const probe = path.join(dir, `.health-storage-${process.pid}`);
    await fs.promises.mkdir(dir, { recursive: true });
    await fs.promises.writeFile(probe, 'ok');
    await fs.promises.unlink(probe);
    return ok('Local disk storage writable', { details: { type: 'local' } });
}

async function checkAi() {
    const key = process.env.GEMINI_API_KEY;
    if (!key) return notConfigured('GEMINI_API_KEY not set');
    const t = Date.now();
    const res = await axios().get('https://generativelanguage.googleapis.com/v1beta/models', {
        params: { pageSize: 1 }, headers: { 'x-goog-api-key': key }, timeout: 5000, validateStatus: () => true,
    });
    const ms = Date.now() - t;
    if (res.status === 400 || res.status === 401 || res.status === 403) return down(`Gemini key rejected (${res.status})`, { latencyMs: ms });
    if (res.status === 429) return degraded('Gemini quota or rate limit reached', { latencyMs: ms });
    if (res.status !== 200) return down(`Gemini API error ${res.status}`, { latencyMs: ms });
    return ok('Gemini reachable', { latencyMs: ms });
}

async function checkCloudflare() {
    const token = process.env.CLOUDFLARE_API_TOKEN;
    if (!token) return notConfigured('Custom-domain automation not set up');
    const t = Date.now();
    const res = await axios().get('https://api.cloudflare.com/client/v4/user/tokens/verify', {
        headers: { Authorization: `Bearer ${token}` }, timeout: 5000, validateStatus: () => true,
    });
    const ms = Date.now() - t;
    if (res.status !== 200 || res.data?.result?.status !== 'active') return down('Cloudflare API token is not active', { latencyMs: ms });
    return ok('Token active', { latencyMs: ms });
}

// ── Config sanity (names only, never values) ────────────────────────────────

const REQUIRED_ENV = ['JWT_SECRET', 'FRONTEND_URL', 'TOKEN_ENCRYPTION_KEY', 'WEBHOOK_VERIFY_TOKEN', 'FB_CLIENT_ID', 'FB_CLIENT_SECRET'];

async function checkConfig() {
    const SystemConfig = require('../../models/SystemConfig');
    const missing = REQUIRED_ENV.filter((k) => !process.env[k]);
    const weak = [];
    if (process.env.JWT_SECRET && process.env.JWT_SECRET.length < 32) weak.push('JWT_SECRET is shorter than 32 characters');
    const config = await SystemConfig.getCachedConfig();
    const details = {
        missing, weak,
        maintenanceMode: !!config?.maintenanceMode,
        setupComplete: process.env.SETUP_COMPLETE === 'true',
    };
    const problems = [];
    if (missing.length) problems.push(`Missing settings: ${missing.join(', ')}`);
    problems.push(...weak);
    if (details.maintenanceMode) problems.push('Maintenance mode is on');
    if (problems.length) return degraded(problems.join('; '), { details });
    return ok('All required settings present', { details });
}

async function checkIntegrations() {
    const SystemConfig = require('../../models/SystemConfig');
    const config = await SystemConfig.getCachedConfig();
    const g = config?.integrations?.google || {};
    const details = {
        turnstile: !!process.env.TURNSTILE_SECRET_KEY,
        fcmPush: !!(process.env.FCM_SERVICE_ACCOUNT_JSON || process.env.FCM_SERVICE_ACCOUNT_PATH),
        apnsPush: !!(process.env.APNS_KEY || process.env.APNS_KEY_PATH),
        googleContacts: !!(g.clientId || g.enabled),
        turnCalls: process.env.TURN_ENABLED === 'true',
    };
    const off = Object.entries(details).filter(([, v]) => !v).map(([k]) => k);
    return ok(off.length ? `Not set up: ${off.join(', ')}` : 'All set up', { details });
}

// ── Registry ────────────────────────────────────────────────────────────────
// critical: a DOWN result makes the whole app DOWN.  alert: send WhatsApp/in-app alerts on changes.
// affectsOverall: false → information only.
// needsDb: reads from the database; while the database is down it is not run and never alerts on its own.

const CHECKS = [
    { id: 'database', label: 'Database', group: 'core', critical: true, alert: true, intervalMs: 30 * SEC, timeoutMs: 4 * SEC, run: checkDatabase },
    { id: 'dbSessions', label: 'Database sessions', group: 'core', alert: true, intervalMs: 60 * SEC, timeoutMs: 5 * SEC, run: checkDbSessions },
    { id: 'redis', label: 'Redis', group: 'core', alert: true, intervalMs: 30 * SEC, timeoutMs: 5 * SEC, run: checkRedis },
    { id: 'eventLoop', label: 'Event loop', group: 'server', intervalMs: 30 * SEC, timeoutMs: 2 * SEC, run: checkEventLoop },
    { id: 'memory', label: 'Memory', group: 'server', intervalMs: 30 * SEC, timeoutMs: 2 * SEC, run: checkMemory },
    { id: 'disk', label: 'Disk', group: 'server', alert: true, intervalMs: 5 * MIN, timeoutMs: 5 * SEC, run: checkDisk },
    { id: 'api', label: 'API traffic', group: 'api', alert: true, intervalMs: 30 * SEC, timeoutMs: 2 * SEC, run: checkApiTraffic },
    { id: 'jobs', label: 'Background jobs', group: 'jobs', alert: true, intervalMs: 30 * SEC, timeoutMs: 2 * SEC, run: checkJobs },
    { id: 'webhookInbox', needsDb: true, label: 'Incoming WhatsApp events', group: 'queues', alert: true, intervalMs: 60 * SEC, timeoutMs: 5 * SEC, run: checkWebhookInbox },
    { id: 'outbound', needsDb: true, label: 'Outgoing WhatsApp messages', group: 'queues', alert: true, intervalMs: 60 * SEC, timeoutMs: 5 * SEC, run: checkOutbound },
    { id: 'campaigns', needsDb: true, label: 'Scheduled campaigns', group: 'queues', alert: true, intervalMs: 60 * SEC, timeoutMs: 5 * SEC, run: checkCampaigns },
    { id: 'whatsapp', needsDb: true, label: 'WhatsApp (Meta)', group: 'external', alert: true, intervalMs: 5 * MIN, timeoutMs: 8 * SEC, run: checkWhatsApp },
    { id: 'payment', needsDb: true, label: 'Payment gateway', group: 'external', alert: true, intervalMs: 5 * MIN, timeoutMs: 8 * SEC, run: checkPayment },
    { id: 'smtp', needsDb: true, label: 'Email (SMTP)', group: 'external', alert: true, intervalMs: 5 * MIN, timeoutMs: 15 * SEC, run: checkSmtp },
    { id: 'storage', needsDb: true, label: 'File storage', group: 'external', alert: true, intervalMs: 5 * MIN, timeoutMs: 8 * SEC, run: checkStorage },
    { id: 'ai', label: 'AI (Gemini)', group: 'external', alert: true, intervalMs: 5 * MIN, timeoutMs: 8 * SEC, run: checkAi },
    { id: 'cloudflare', label: 'Cloudflare API', group: 'external', alert: true, intervalMs: 5 * MIN, timeoutMs: 8 * SEC, run: checkCloudflare },
    { id: 'config', needsDb: true, label: 'Configuration', group: 'config', intervalMs: 5 * MIN, timeoutMs: 5 * SEC, run: checkConfig },
    { id: 'integrations', needsDb: true, label: 'Optional integrations', group: 'config', affectsOverall: false, intervalMs: 5 * MIN, timeoutMs: 5 * SEC, run: checkIntegrations },
];

module.exports = { CHECKS, startLoopMonitor, checkDatabase, checkDbSessions, checkOutbound };
