// In-memory API traffic metrics for the health page: request counts, 4xx/5xx, latency percentiles,
// and the slowest / most failing routes over the last 60 minutes. One bucket per minute.
// Stores only route patterns, status codes and durations: no bodies, query strings, IPs or user ids.

const LAT_BOUNDS = [25, 50, 100, 200, 300, 500, 750, 1000, 1500, 2000, 3000, 5000, 10000, Infinity];
const MINUTES = 60;
const MAX_ROUTES_PER_BUCKET = 400;

let buckets = new Map(); // minute index → bucket

const minuteOf = (t) => Math.floor(t / 60000);

function newBucket() {
    return { count: 0, c4xx: 0, c5xx: 0, hist: new Array(LAT_BOUNDS.length).fill(0), routes: new Map() };
}

// Turn a concrete path into a pattern so ids never end up in the metrics.
function normalizePath(p) {
    return String(p || '')
        .split('?')[0]
        .split('/')
        .map((seg) => {
            if (!seg) return seg;
            if (/^\d+$/.test(seg)) return ':id';
            if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(seg)) return ':id';
            if (/^[0-9a-f]{16,}$/i.test(seg)) return ':id';
            if (seg.length > 24 && /[0-9]/.test(seg)) return ':id';
            return seg;
        })
        .join('/');
}

function routeKey(req) {
    if (req.route && req.route.path !== undefined && typeof req.route.path === 'string') {
        return `${req.method} ${req.baseUrl || ''}${req.route.path}`;
    }
    return `${req.method} ${normalizePath(req.originalUrl || req.url)}`;
}

function record({ route, status, ms, now = Date.now() }) {
    const m = minuteOf(now);
    let b = buckets.get(m);
    if (!b) {
        b = newBucket();
        buckets.set(m, b);
        for (const key of buckets.keys()) if (key <= m - MINUTES) buckets.delete(key);
    }
    b.count += 1;
    if (status >= 500) b.c5xx += 1; else if (status >= 400) b.c4xx += 1;
    let i = 0;
    while (ms > LAT_BOUNDS[i]) i += 1;
    b.hist[i] += 1;

    const key = b.routes.has(route) || b.routes.size < MAX_ROUTES_PER_BUCKET ? route : 'other';
    let r = b.routes.get(key);
    if (!r) { r = { count: 0, c5xx: 0, totalMs: 0, maxMs: 0 }; b.routes.set(key, r); }
    r.count += 1;
    if (status >= 500) r.c5xx += 1;
    r.totalMs += ms;
    if (ms > r.maxMs) r.maxMs = ms;
}

/** Express middleware. Health endpoints themselves are not counted. */
function middleware(req, res, next) {
    const start = process.hrtime.bigint();
    res.on('finish', () => {
        try {
            const path = req.originalUrl || req.url || '';
            if (path.startsWith('/api/health') || path.startsWith('/api/admin/health')) return;
            const ms = Number(process.hrtime.bigint() - start) / 1e6;
            record({ route: routeKey(req), status: res.statusCode, ms });
        } catch { /* metrics must never break a request */ }
    });
    next();
}

function percentile(hist, total, p) {
    if (!total) return null;
    const target = total * p;
    let acc = 0;
    for (let i = 0; i < hist.length; i += 1) {
        acc += hist[i];
        if (acc >= target) return LAT_BOUNDS[i] === Infinity ? LAT_BOUNDS[i - 1] : LAT_BOUNDS[i];
    }
    return LAT_BOUNDS[LAT_BOUNDS.length - 2];
}

/** Totals over the last `minutes` minutes (the current, partial minute included). */
function snapshot(minutes = 15, now = Date.now()) {
    const from = minuteOf(now) - minutes + 1;
    const hist = new Array(LAT_BOUNDS.length).fill(0);
    const routes = new Map();
    let count = 0, c4xx = 0, c5xx = 0;
    for (const [m, b] of buckets) {
        if (m < from) continue;
        count += b.count; c4xx += b.c4xx; c5xx += b.c5xx;
        b.hist.forEach((n, i) => { hist[i] += n; });
        for (const [k, r] of b.routes) {
            const t = routes.get(k) || { count: 0, c5xx: 0, totalMs: 0, maxMs: 0 };
            t.count += r.count; t.c5xx += r.c5xx; t.totalMs += r.totalMs; t.maxMs = Math.max(t.maxMs, r.maxMs);
            routes.set(k, t);
        }
    }
    const list = [...routes.entries()].map(([route, r]) => ({
        route, count: r.count, errors5xx: r.c5xx,
        avgMs: Math.round(r.totalMs / r.count), maxMs: Math.round(r.maxMs),
    }));
    return {
        minutes,
        requests: count,
        perMinute: Math.round((count / minutes) * 10) / 10,
        errors4xx: c4xx,
        errors5xx: c5xx,
        errorRate5xx: count ? Math.round((c5xx / count) * 10000) / 100 : 0, // percent
        p50Ms: percentile(hist, count, 0.5),
        p95Ms: percentile(hist, count, 0.95),
        slowest: list.filter((r) => r.count >= 3).sort((a, b) => b.avgMs - a.avgMs).slice(0, 10),
        failing: list.filter((r) => r.errors5xx > 0).sort((a, b) => b.errors5xx - a.errors5xx).slice(0, 10),
    };
}

const _reset = () => { buckets = new Map(); };

module.exports = { middleware, record, snapshot, normalizePath, _reset };
