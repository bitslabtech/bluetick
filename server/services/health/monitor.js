// Runs every health check on its own interval, keeps the latest result of each and a 24-hour history
// (one point per minute, in memory), and raises alerts when a check goes bad or recovers.
// Each server instance monitors itself; reports carry hostname and pid to tell instances apart.

const os = require('os');
const { STATUS, overallStatus, cleanMessage } = require('./status');
const { AlertTracker } = require('./alerts');
const { CHECKS, startLoopMonitor } = require('./checks');

const HISTORY_MINUTES = 24 * 60;
const MAX_INCIDENTS = 100;
const RECHECK_THROTTLE_MS = 30 * 1000;

const startedAt = Date.now();
let checks = CHECKS;
const results = new Map();
const inflight = new Map();
let history = [];
let incidents = [];
let timers = [];
let tracker = new AlertTracker();
let lastFullRecheck = 0;
let notifier = defaultNotifier;

function instanceInfo() {
    return {
        hostname: os.hostname(),
        pid: process.pid,
        node: process.version,
        env: process.env.APP_ENV || process.env.NODE_ENV || 'development',
        commit: (process.env.RAILWAY_GIT_COMMIT_SHA || process.env.SOURCE_COMMIT || process.env.GIT_COMMIT || '').slice(0, 7) || null,
        startedAt: new Date(startedAt).toISOString(),
        uptimeSec: Math.round(process.uptime()),
    };
}

function withTimeout(promise, ms) {
    let timer;
    return Promise.race([
        promise,
        new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(`Timed out after ${ms / 1000}s`)), ms); timer.unref?.(); }),
    ]).finally(() => clearTimeout(timer));
}

/** Run one check now (joins a run already in progress). Never throws. */
function runCheck(id) {
    const def = checks.find((c) => c.id === id);
    if (!def) return Promise.resolve(null);
    if (inflight.has(id)) return inflight.get(id);
    const p = (async () => {
        const t = Date.now();
        let out;
        // One database outage should read as one problem, not ten: checks that need the database
        // wait for it instead of each failing (and alerting) on their own.
        const db = results.get('database');
        const blockedByDb = def.needsDb && db && db.status === STATUS.DOWN;
        if (blockedByDb) {
            out = { status: STATUS.DOWN, message: 'Not checked: the database is down' };
        } else {
            try {
                out = await withTimeout(Promise.resolve().then(def.run), def.timeoutMs || 5000);
            } catch (err) {
                out = { status: STATUS.DOWN, message: err && err.message ? err.message : 'Check failed' };
            }
        }
        const result = {
            id: def.id, label: def.label, group: def.group,
            critical: !!def.critical, affectsOverall: def.affectsOverall !== false,
            status: out.status,
            message: cleanMessage(out.message),
            latencyMs: out.latencyMs !== undefined ? out.latencyMs : Date.now() - t,
            details: out.details || null,
            checkedAt: new Date().toISOString(),
            intervalMs: def.intervalMs,
        };
        const prev = results.get(id);
        result.since = prev && prev.status === result.status ? prev.since : result.checkedAt;
        results.set(id, result);
        if (def.alert && !blockedByDb) handleAlert(def, result);
        return result;
    })().finally(() => inflight.delete(id));
    inflight.set(id, p);
    return p;
}

function handleAlert(def, result) {
    const event = tracker.observe(def.id, result.status);
    if (!event) return;
    const incident = {
        checkId: def.id, label: def.label, type: event.type,
        status: event.type === 'down' ? result.status : STATUS.OK,
        message: result.message,
        at: new Date().toISOString(),
        since: event.since ? new Date(event.since).toISOString() : null,
        durationMs: event.durationMs || null,
        hostname: os.hostname(),
    };
    incidents.unshift(incident);
    if (incidents.length > MAX_INCIDENTS) incidents.length = MAX_INCIDENTS;
    Promise.resolve().then(() => notifier(incident)).catch((e) => console.error('[HEALTH] Alert failed:', e.message));
}

const fmtDuration = (ms) => {
    const m = Math.round(ms / 60000);
    if (m < 1) return 'under a minute';
    if (m < 60) return `${m} min`;
    return `${Math.floor(m / 60)}h ${m % 60}m`;
};

async function defaultNotifier(incident) {
    const AdminNotification = require('../../models/AdminNotification');
    const { sendAdminAlert } = require('../systemMessenger');
    const isDown = incident.type === 'down';
    const word = incident.status === STATUS.DOWN ? 'DOWN' : 'NEEDS ATTENTION';
    const text = isDown
        ? `Health: ${incident.label} ${incident.status === STATUS.DOWN ? 'is DOWN' : 'NEEDS ATTENTION'}. ${incident.message}`
        : `Health: ${incident.label} RECOVERED after ${fmtDuration(incident.durationMs || 0)}`;
    await AdminNotification.create({
        type: 'SYSTEM_ALERT',
        message: text.slice(0, 250),
        data: { source: 'health', ...incident },
    }).catch((e) => console.error('[HEALTH] Could not save incident:', e.message));
    if (isDown) {
        await sendAdminAlert('health_down', text, { check: incident.label, status: word, detail: incident.message }, { defaultEnabled: true });
    } else {
        await sendAdminAlert('health_recovered', text, { check: incident.label, duration: fmtDuration(incident.durationMs || 0) }, { defaultEnabled: true });
    }
}

function recordHistory() {
    const all = [...results.values()];
    const point = { t: new Date().toISOString(), overall: overallStatus(all), checks: {} };
    for (const r of all) point.checks[r.id] = r.status;
    history.push(point);
    if (history.length > HISTORY_MINUTES) history = history.slice(-HISTORY_MINUTES);
}

function start() {
    if (timers.length) return;
    startLoopMonitor();
    for (const def of checks) {
        // External services wait 20s after boot so they never slow down startup.
        const firstDelay = def.group === 'external' ? 20 * 1000 : 2 * 1000;
        const first = setTimeout(() => runCheck(def.id), firstDelay);
        first.unref?.();
        const t = setInterval(() => runCheck(def.id), def.intervalMs);
        t.unref?.();
        timers.push(first, t);
    }
    const h = setInterval(recordHistory, 60 * 1000);
    h.unref?.();
    timers.push(h);
    console.log(`[HEALTH] Monitor started with ${checks.length} checks.`);
}

function stop() {
    timers.forEach((t) => { clearTimeout(t); clearInterval(t); });
    timers = [];
}

/** Force a fresh run: one check, or all of them (all is throttled to once per 30s). */
async function recheck(id) {
    if (id) {
        if (!checks.some((c) => c.id === id)) return { error: 'Unknown check' };
        return { results: [await runCheck(id)] };
    }
    const now = Date.now();
    if (now - lastFullRecheck < RECHECK_THROTTLE_MS) {
        return { throttled: true, retryInSec: Math.ceil((RECHECK_THROTTLE_MS - (now - lastFullRecheck)) / 1000) };
    }
    lastFullRecheck = now;
    // The database goes first so checks that need it know whether it is up.
    const first = checks.filter((c) => c.id === 'database');
    const rest = checks.filter((c) => c.id !== 'database');
    const a = await Promise.all(first.map((c) => runCheck(c.id)));
    const b = await Promise.all(rest.map((c) => runCheck(c.id)));
    return { results: [...a, ...b] };
}

function getReport() {
    const list = checks.map((c) => results.get(c.id) || {
        id: c.id, label: c.label, group: c.group, critical: !!c.critical, affectsOverall: c.affectsOverall !== false,
        status: 'pending', message: 'Not checked yet', checkedAt: null, intervalMs: c.intervalMs,
    });
    return {
        status: overallStatus(list),
        generatedAt: new Date().toISOString(),
        instance: instanceInfo(),
        checks: list,
        api: {
            last5: require('./apiMetrics').snapshot(5),
            last15: require('./apiMetrics').snapshot(15),
            last60: require('./apiMetrics').snapshot(60),
        },
        incidents: incidents.slice(0, 20),
    };
}

const getStatus = () => overallStatus([...results.values()]);
const getResult = (id) => results.get(id) || null;

function getHistory(hours = 24) {
    const cutoff = Date.now() - Math.min(Math.max(hours, 1), 24) * 3600 * 1000;
    return history.filter((p) => new Date(p.t).getTime() >= cutoff);
}

// Test hooks
function _setup({ checks: c, notifier: n, tracker: tr } = {}) {
    stop();
    if (c) checks = c;
    if (n) notifier = n;
    tracker = tr || new AlertTracker();
    results.clear(); inflight.clear(); history = []; incidents = []; lastFullRecheck = 0;
}

module.exports = { start, stop, runCheck, recheck, getReport, getStatus, getResult, getHistory, recordHistory, instanceInfo, _setup };
