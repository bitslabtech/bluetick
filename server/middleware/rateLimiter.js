const rateLimit = require('express-rate-limit');
const RedisStore = require('rate-limit-redis').default;
const Redis = require('ioredis');
const SystemConfig = require('../models/SystemConfig');
const { getRealIp } = require('../utils/ip');

// Initialize Redis if REDIS_URL is provided
let redisClient = null;
if (process.env.REDIS_URL) {
    redisClient = new Redis(process.env.REDIS_URL, {
        maxRetriesPerRequest: 3,
        retryStrategy: (times) => {
            if (times > 3) return null; // stop retrying, fall back
            return Math.min(times * 50, 2000);
        }
    });
    redisClient.on('error', (err) => {
        console.error('[RATE LIMITER] Redis error (using graceful fallback):', err.message);
    });
    redisClient.on('connect', () => {
        console.log('[RATE LIMITER] Connected to Redis.');
    });
    require('../services/health/redisRegistry').registerRedis('rateLimiter', redisClient);
} else {
    console.warn('[RATE LIMITER] REDIS_URL not set. Falling back to in-memory store.');
}

// Build the store for a limiter. #37: previously this was called ONCE at import time and
// only returned a RedisStore when redisClient.status === 'ready'. At import the ioredis
// client is still 'connecting', so it ALWAYS returned undefined and every limiter fell
// back to the in-memory store permanently — even with REDIS_URL set, limits were never
// shared across instances. Fix: create the RedisStore eagerly whenever REDIS_URL is set.
// ioredis buffers commands issued before the socket is ready (offline queue) and flushes
// them on connect, so there is no need to gate on 'ready'. Each limiter gets its OWN key
// prefix so their counters never collide in Redis (global vs auth were both 'rl:' before).
const buildStore = (prefix) => {
    if (!redisClient) return undefined; // no REDIS_URL → express-rate-limit's default memory store
    return new RedisStore({
        sendCommand: (...args) => redisClient.call(...args),
        prefix,
    });
};

// Unified global rate limiter instance (reused across all requests)
const globalLimiterInstance = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutes window
    // Dynamic maxRequests fetched from DB cache on every validation
    max: async (req) => {
        try {
            const config = await SystemConfig.getCachedConfig();
            return config?.settings?.rateLimit?.maxRequests || 1000;
        } catch (err) {
            console.error("[RATE LIMITER ERROR] Failed to fetch dynamic max requests:", err);
            return 1000; // Safe default fallback
        }
    },
    store: buildStore('rl:global:'),
    // Prevent proxy bypass / blocking proxies instead of clients
    keyGenerator: (req) => {
        return getRealIp(req);
    },
    // Prevent legimate Meta webhook push traffic from getting rate-limited
    // and the website's own page checks: nginx asks /api/seo-render on every blog and feature page
    // view, all from one IP, so counting them would soon block real pages
    skip: (req) => {
        return req.originalUrl?.startsWith('/api/webhook') || req.path?.startsWith('/webhook')
            || req.originalUrl?.startsWith('/api/seo-render/');
    },
    message: { error: 'Too many requests from this IP, please try again later.' },
    standardHeaders: true,
    legacyHeaders: false,
});

const globalLimiter = (req, res, next) => {
    // We dynamically apply the store to allow fallback if Redis disconnects mid-flight
    // Note: express-rate-limit handles dynamic store injection if needed, but it's
    // safer to rely on the instance creation for the fallback logic.
    return globalLimiterInstance(req, res, next);
};

// Strict auth limiter for brute-force protection (login, register, forgot-password)
const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: 20, // Limit each IP to 20 auth requests per window
    store: buildStore('rl:auth:'),
    keyGenerator: (req) => {
        return getRealIp(req);
    },
    message: { error: 'Too many login attempts from this IP, please try again after 15 minutes.' },
    standardHeaders: true,
    legacyHeaders: false,
});

module.exports = {
    globalLimiter,
    authLimiter
};
