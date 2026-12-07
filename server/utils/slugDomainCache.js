'use strict';

// ─────────────────────────────────────────────────────────────────────────────
// Shared slug → custom-domain redirect cache  (audit #36)
//
// The public `/store/:slug` route 301-redirects visitors to a store's verified
// custom domain. To avoid a DB hit on every visit it caches the slug→domain
// mapping in memory. Previously this cache lived as a private Map inside
// server/index.js, so nothing could clear it when a merchant changed or removed
// their custom domain — a removed domain kept emitting 301s for the full TTL.
//
// This module makes the cache a shared singleton with an explicit `invalidate()`
// so the store-update routes can clear the entry the instant a domain changes.
// The TTL is also shortened so that, even on paths we forget to invalidate (or
// on a second server instance that did not handle the write), a stale redirect
// self-heals quickly.
//
// NOTE: this is per-process memory. With multiple server instances, invalidate()
// only clears the local instance; the short TTL is what bounds staleness on the
// other instances. That is acceptable for a redirect hint (see audit #36 — this
// is a minor issue on a single instance). If/when the app scales out, move this
// to Redis pub/sub so an invalidation fans out to every instance.
// ─────────────────────────────────────────────────────────────────────────────

// Shortened from the old 5 minutes to 60s: bounds how long a removed/changed
// domain can keep redirecting on any path we did not explicitly invalidate.
// Override with SLUG_DOMAIN_CACHE_TTL_MS (milliseconds) if needed.
const TTL_MS = (() => {
    const raw = parseInt(process.env.SLUG_DOMAIN_CACHE_TTL_MS, 10);
    return Number.isFinite(raw) && raw > 0 ? raw : 60 * 1000;
})();

// slug → { customDomain: string|null, expiresAt: number }
const _cache = new Map();

/**
 * Return the cached custom domain for a slug, or null if absent/expired.
 * A cached value of `null` (store has no verified domain) is a valid negative
 * cache entry and is returned as null — identical to a miss for the caller's
 * purposes, but it still spares the DB query inside its TTL.
 */
function get(slug) {
    if (!slug) return null;
    const entry = _cache.get(slug);
    if (!entry) return null;
    if (entry.expiresAt <= Date.now()) {
        _cache.delete(slug);
        return null;
    }
    return entry.customDomain || null;
}

/**
 * True if we have a fresh entry for this slug (positive OR negative), so the
 * caller can skip the DB query entirely. Lets callers distinguish "known: no
 * domain" from "unknown".
 */
function has(slug) {
    if (!slug) return false;
    const entry = _cache.get(slug);
    if (!entry) return false;
    if (entry.expiresAt <= Date.now()) {
        _cache.delete(slug);
        return false;
    }
    return true;
}

/**
 * Cache the slug→domain mapping. Pass a falsy customDomain to cache the
 * negative result (store exists/visible but has no verified custom domain).
 */
function set(slug, customDomain) {
    if (!slug) return;
    _cache.set(slug, {
        customDomain: customDomain || null,
        expiresAt: Date.now() + TTL_MS,
    });
}

/**
 * Drop the cached entry for a slug. Call this whenever a store's custom domain
 * (or its verification status) changes or is removed, so the redirect stops /
 * updates immediately rather than after the TTL.
 */
function invalidate(slug) {
    if (!slug) return;
    _cache.delete(slug);
}

/** Clear the entire cache (tests / admin tooling). */
function clear() {
    _cache.clear();
}

module.exports = { get, has, set, invalidate, clear, TTL_MS };
