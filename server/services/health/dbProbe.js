// Database health checks on a connection of their own, outside the app's pool, so they still answer when
// every pooled connection is stuck. On 13 Dec 2026 a psql window left "idle in transaction" for 15 hours
// held a table; a deploy's ALTER TABLE queued behind it, and every app query queued behind that. The
// pool's SELECT 1 could only time out, and nothing said which session was to blame.
//
// Reports pids, states, program names and ages only: never query text, which can hold phone numbers or ids.
const { Client } = require('pg');
const { STATUS } = require('./status');

const PROBE_APP_NAME = 'health-monitor';
const IDLE_IN_TRANSACTION_LIMIT_SEC = 15 * 60; // an unfinished transaction left open this long
const LOCK_WAIT_LIMIT_SEC = 30;                 // a query waiting this long for a locked table

async function withProbeClient(fn, { timeoutMs = 3000 } = {}) {
    const { sequelize } = require('../../config/database');
    const cfg = sequelize.connectionManager.config;
    const ssl = sequelize.options.dialectOptions && sequelize.options.dialectOptions.ssl;
    const client = new Client({
        user: cfg.username, password: cfg.password, host: cfg.host, port: cfg.port, database: cfg.database,
        connectionTimeoutMillis: timeoutMs, statement_timeout: timeoutMs, application_name: PROBE_APP_NAME,
        ...(ssl ? { ssl } : {}),
    });
    client.on('error', () => { /* reported through the failed query */ });
    await client.connect();
    try {
        return await fn(client);
    } finally {
        client.end().catch(() => {});
    }
}

// Sessions that are either inside an unfinished transaction and idle, or waiting for a lock.
const SESSIONS_SQL = `
    SELECT pid, state, application_name AS app, wait_event_type AS wait,
           EXTRACT(EPOCH FROM now() - xact_start)::int   AS xact_sec,
           EXTRACT(EPOCH FROM now() - state_change)::int AS state_sec,
           EXTRACT(EPOCH FROM now() - query_start)::int  AS query_sec,
           pg_blocking_pids(pid) AS blocked_by
    FROM pg_stat_activity
    WHERE datname = current_database() AND pid <> pg_backend_pid() AND backend_type = 'client backend'
      AND (state LIKE 'idle in transaction%' OR wait_event_type = 'Lock')`;

function fmtAge(sec) {
    const s = Math.max(0, Math.round(Number(sec) || 0));
    if (s < 60) return `${s}s`;
    const m = Math.floor(s / 60);
    if (m < 60) return `${m} min`;
    return `${Math.floor(m / 60)}h ${m % 60}m`;
}

const who = (r) => `session ${r.pid} (${r.app || 'app'})`;

/** Turns SESSIONS_SQL rows into a check result. Pure, for tests. */
function evaluateSessions(rows) {
    const list = (rows || []).map((r) => ({
        pid: Number(r.pid), state: r.state, app: r.app || '', wait: r.wait || null,
        xactSec: Number(r.xact_sec) || 0, stateSec: Number(r.state_sec) || 0, querySec: Number(r.query_sec) || 0,
        blockedBy: (r.blocked_by || []).map(Number),
    }));
    const byPid = new Map(list.map((r) => [r.pid, r]));
    const idle = list.filter((r) => /^idle in transaction/.test(r.state || '') && r.stateSec >= IDLE_IN_TRANSACTION_LIMIT_SEC);
    const waiting = list.filter((r) => r.wait === 'Lock' && r.querySec >= LOCK_WAIT_LIMIT_SEC);
    const details = {
        idleInTransaction: idle.map((r) => ({ pid: r.pid, app: r.app, state: r.state, openForSec: r.xactSec })),
        waitingOnLocks: waiting.length,
    };

    if (waiting.length) {
        // The sessions everything is queued behind: blockers that are not themselves waiting.
        const waitingPids = new Set(waiting.map((r) => r.pid));
        const roots = [...new Set(waiting.flatMap((r) => r.blockedBy))].filter((pid) => !waitingPids.has(pid));
        const longest = Math.max(...waiting.map((r) => r.querySec));
        const held = roots.length
            ? roots.slice(0, 3).map((pid) => {
                const r = byPid.get(pid);
                return r ? `${who(r)}, ${r.state} for ${fmtAge(r.stateSec)}` : `session ${pid}`;
            }).join('; ')
            : 'sessions that are waiting on each other';
        const fix = roots.length ? ` If it is a forgotten window or job, end it: SELECT pg_terminate_backend(${roots[0]});` : '';
        details.blockedBy = roots;
        return {
            status: STATUS.DOWN,
            message: `${waiting.length} quer${waiting.length === 1 ? 'y has' : 'ies have'} waited over ${LOCK_WAIT_LIMIT_SEC}s for a locked table (longest ${fmtAge(longest)}). Held by ${held}.${fix}`,
            details,
        };
    }

    if (idle.length) {
        const oldest = idle.reduce((a, b) => (b.xactSec > a.xactSec ? b : a));
        return {
            status: STATUS.DEGRADED,
            message: `${who(oldest)} has left a transaction unfinished for ${fmtAge(oldest.xactSec)}`
                + `${idle.length > 1 ? ` (and ${idle.length - 1} more)` : ''}. It holds tables and can block deploys and app queries. `
                + `Finish it with COMMIT or ROLLBACK in that window, or end it: SELECT pg_terminate_backend(${oldest.pid});`,
            details,
        };
    }

    return { status: STATUS.OK, message: 'No stuck sessions', details };
}

module.exports = {
    withProbeClient, evaluateSessions, SESSIONS_SQL, PROBE_APP_NAME,
    IDLE_IN_TRANSACTION_LIMIT_SEC, LOCK_WAIT_LIMIT_SEC,
};
