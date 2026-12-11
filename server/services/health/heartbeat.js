// Heartbeats for background jobs. scheduler.js starts its jobs through every(), which records when each
// run started and finished and whether it threw, so the health monitor can tell a stalled job apart
// from a healthy one. A job that catches its own errors must re-throw them for the failure to count.

const { STATUS } = require('./status');

const jobs = new Map();

function register(name, label, intervalMs) {
    if (!jobs.has(name)) {
        jobs.set(name, {
            name, label, intervalMs,
            registeredAt: Date.now(),
            lastStartAt: null, lastRunAt: null, lastDurationMs: null,
            lastError: null, lastErrorAt: null,
            runs: 0, failures: 0, running: false,
        });
    }
    return jobs.get(name);
}

/** Run one tick of a job and record the outcome. Never throws. */
async function runTick(name, fn) {
    const job = jobs.get(name);
    const start = Date.now();
    if (job) { job.lastStartAt = start; job.running = true; }
    try {
        await fn();
        if (job) { job.lastError = null; }
    } catch (err) {
        if (job) {
            job.failures += 1;
            job.lastError = String(err && err.message ? err.message : err).slice(0, 300);
            job.lastErrorAt = Date.now();
        }
    } finally {
        if (job) {
            job.running = false;
            job.runs += 1;
            job.lastRunAt = Date.now();
            job.lastDurationMs = job.lastRunAt - start;
        }
    }
}

/** setInterval with a heartbeat. Returns the interval handle. */
function every(name, label, intervalMs, fn) {
    register(name, label, intervalMs);
    return setInterval(() => { runTick(name, fn); }, intervalMs);
}

/**
 * Status of one job at time `now`.
 * Overdue by more than 2× its interval, or its last run threw → degraded; overdue by more than 5× → down.
 * Before its first run, the time since it was registered counts.
 */
function evaluate(job, now = Date.now()) {
    const since = job.lastRunAt || job.registeredAt;
    const overdueBy = now - since;
    if (overdueBy > job.intervalMs * 5) return { status: STATUS.DOWN, reason: 'has not run for a long time' };
    if (overdueBy > job.intervalMs * 2) return { status: STATUS.DEGRADED, reason: 'is overdue' };
    if (job.lastError) return { status: STATUS.DEGRADED, reason: 'failed on its last run' };
    return { status: STATUS.OK, reason: '' };
}

const getJobs = () => [...jobs.values()];
const _reset = () => jobs.clear();

module.exports = { every, register, runTick, evaluate, getJobs, _reset };
