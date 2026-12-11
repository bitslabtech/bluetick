'use strict';

/**
 * Per-account login lockout  (audit #37)
 *
 * The IP rate limiter (middleware/rateLimiter.js authLimiter) only slows brute-force from
 * a SINGLE IP. An attacker spraying one account's password from many IPs (or hitting
 * /mobile-login, which has no Turnstile) is not stopped by it. This adds a lockout keyed on
 * the ACCOUNT (normalized email): after a threshold of failed attempts within a window, that
 * account's logins are refused for a cooldown, regardless of source IP.
 *
 * Storage mirrors utils/otpStore.js: Redis when REDIS_URL is set (shared across instances),
 * otherwise an in-memory Map (fine for a single instance). Every public call is FAIL-OPEN:
 * if the backing store errors, we never block a legitimate login — we just lose that one
 * data point. The lockout is defense-in-depth, not the primary auth control.
 *
 * Tunables (env, all optional):
 *   LOGIN_LOCKOUT_MAX_ATTEMPTS  default 10   failures within the window before locking
 *   LOGIN_LOCKOUT_WINDOW_MIN    default 15   minutes the failure counter accumulates over
 *   LOGIN_LOCKOUT_MINUTES       default 15   minutes an account stays locked once tripped
 */

const Redis = require('ioredis');

const MEMORY_STORE = new Map(); // key -> { count, firstAt, lockedUntil }

let redis = null;
if (process.env.REDIS_URL) {
    redis = new Redis(process.env.REDIS_URL, {
        maxRetriesPerRequest: 3,
        retryStrategy: (times) => (times > 3 ? null : Math.min(times * 50, 2000)),
    });
    redis.on('error', (err) => console.error('[LOGIN LOCKOUT] Redis error (using fallback):', err.message));
    redis.on('connect', () => console.log('[LOGIN LOCKOUT] Connected to Redis.'));
    require('../services/health/redisRegistry').registerRedis('loginLockout', redis);
}

const toPosInt = (v, def) => {
    const n = parseInt(v, 10);
    return Number.isFinite(n) && n > 0 ? n : def;
};

const MAX_ATTEMPTS = toPosInt(process.env.LOGIN_LOCKOUT_MAX_ATTEMPTS, 10);
const WINDOW_MS = toPosInt(process.env.LOGIN_LOCKOUT_WINDOW_MIN, 15) * 60 * 1000;
const LOCK_MS = toPosInt(process.env.LOGIN_LOCKOUT_MINUTES, 15) * 60 * 1000;

const keyFor = (id) => `loginfail:${String(id || '').trim().toLowerCase()}`;
const redisReady = () => redis && redis.status === 'ready';

async function readState(key) {
    if (redisReady()) {
        const raw = await redis.get(key);
        return raw ? JSON.parse(raw) : null;
    }
    const s = MEMORY_STORE.get(key);
    return s || null;
}

async function writeState(key, state, ttlMs) {
    if (redisReady()) {
        await redis.set(key, JSON.stringify(state), 'PX', Math.max(ttlMs, 1000));
    } else {
        MEMORY_STORE.set(key, state);
        // Best-effort memory cleanup so the Map can't grow unbounded.
        setTimeout(() => {
            const cur = MEMORY_STORE.get(key);
            if (cur && cur === state) MEMORY_STORE.delete(key);
        }, Math.max(ttlMs, 1000)).unref?.();
    }
}

async function dropState(key) {
    if (redisReady()) {
        await redis.del(key);
    } else {
        MEMORY_STORE.delete(key);
    }
}

/**
 * Is this account currently locked? Returns { locked, retryAfterSec }.
 * Fail-open: returns { locked:false } on any store error or missing id.
 */
async function checkLocked(id) {
    try {
        if (!id) return { locked: false };
        const s = await readState(keyFor(id));
        const now = Date.now();
        if (s && s.lockedUntil && s.lockedUntil > now) {
            return { locked: true, retryAfterSec: Math.ceil((s.lockedUntil - now) / 1000) };
        }
        return { locked: false };
    } catch (e) {
        return { locked: false };
    }
}

/**
 * Record one failed login for this account. Returns { locked, retryAfterSec, remaining }.
 * Fail-open: returns { locked:false } on any store error or missing id.
 */
async function recordFailure(id) {
    try {
        if (!id) return { locked: false };
        const key = keyFor(id);
        const now = Date.now();
        let s = await readState(key);
        // Start a fresh window if there is none, the window elapsed, or a prior lock expired.
        if (!s || (s.firstAt && now - s.firstAt > WINDOW_MS) || (s.lockedUntil && s.lockedUntil <= now)) {
            s = { count: 0, firstAt: now, lockedUntil: 0 };
        }
        s.count += 1;
        let ttlMs = WINDOW_MS - (now - s.firstAt);
        if (s.count >= MAX_ATTEMPTS) {
            s.lockedUntil = now + LOCK_MS;
            ttlMs = LOCK_MS;
        }
        await writeState(key, s, Math.max(ttlMs, 1000));
        if (s.lockedUntil > now) {
            return { locked: true, retryAfterSec: Math.ceil((s.lockedUntil - now) / 1000) };
        }
        return { locked: false, remaining: Math.max(0, MAX_ATTEMPTS - s.count) };
    } catch (e) {
        return { locked: false };
    }
}

/** Clear the failure record for an account (call on successful login). Fail-open. */
async function clearFailures(id) {
    try {
        if (id) await dropState(keyFor(id));
    } catch (e) { /* ignore */ }
}

module.exports = {
    checkLocked,
    recordFailure,
    clearFailures,
    // exported for tests / introspection
    _config: { MAX_ATTEMPTS, WINDOW_MS, LOCK_MS },
};
