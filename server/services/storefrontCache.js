'use strict';
/**
 * Public storefront data, kept in memory per store (database plan, Phase 4.4a).
 *
 * Every storefront page used to load the whole store row, the owner, the plan and every product
 * from the database on every visit. Here that work is done once per store and kept until the
 * store, one of its products or categories, or the owner's plan changes (model hooks clear it at
 * once), or for at most STOREFRONT_CACHE_MS (60 s by default, 0 = off, off under Jest). The time
 * limit is the safety net for writes that skip the model hooks (raw SQL) and for other server
 * instances, which only see their own hooks.
 *
 * The entry holds exactly what GET /public/:slug has always returned (public projection, category
 * names filled in), so the old endpoint can be served from it unchanged, and the newer, smaller
 * endpoints (routes/storefrontPublic.js) are cut from the same data.
 */

const { projectPublicStore, projectPublicProduct } = require('../utils/publicStoreView');

const MAX_ENTRIES = 100;              // stores kept
const MAX_PRODUCTS_TO_CACHE = 5000;   // a bigger catalogue is served fresh every time

function ttlMs() {
    const raw = parseInt(process.env.STOREFRONT_CACHE_MS, 10);
    if (Number.isFinite(raw)) return Math.max(0, raw);
    return process.env.JEST_WORKER_ID ? 0 : 60000;
}

const entries = new Map();   // key ('slug:<slug>' | 'domain:<host>') -> { at, data, storeId }
const loading = new Map();   // key -> Promise
const keysByStore = new Map(); // storeId -> Set of keys
let generation = 0;          // bumped by clearAll so a load that started before it is not kept

const m = (name) => require(`../models/${name}`);

class StorefrontError extends Error {
    constructor(status, message) { super(message); this.status = status; }
}

/**
 * Load one store's public data from the database, the same way GET /public/:slug always has.
 * Throws StorefrontError(404 | 403) when the store must not be shown.
 */
async function loadFromDb(where) {
    const WaStore = m('WaStore');
    const WaProduct = m('WaProduct');
    const User = m('User');
    const { resolvePlanForUser } = require('./accountPlan');
    const { loadCategoryIndex, projectStoreCategories, projectProductCategories } = require('./storeCategories');

    const store = await WaStore.findOne({ where: { ...where, isActive: true } });
    if (!store) throw new StorefrontError(404, 'Store not found or inactive');

    const owner = await User.findByPk(store.userId, { attributes: ['id', 'plan', 'planStatus', 'planId'] });
    if (!owner || (owner.planStatus !== 'Active' && owner.planStatus !== 'Trial')) {
        return { storeId: store.id, error: { status: 403, message: 'This store is currently unavailable.' } };
    }
    const ownerPlan = await resolvePlanForUser(owner);
    if (!ownerPlan || !ownerPlan.allowWaStore) {
        return { storeId: store.id, error: { status: 403, message: 'This store is currently unavailable due to plan restrictions.' } };
    }

    // Out-of-stock products are listed only when the store shows them with a badge
    const showOutOfStock = store.inventoryConfig?.showOutOfStock === true;
    const stockWhere = showOutOfStock ? { storeId: store.id } : { storeId: store.id, inStock: true };
    const [products, trending] = await Promise.all([
        WaProduct.findAll({ where: stockWhere, order: [['createdAt', 'DESC']] }),
        WaProduct.findAll({ where: { ...stockWhere, isTrending: true }, order: [['updatedAt', 'DESC']], limit: store.trendingLimit || 8 }),
    ]);

    const storeJson = projectPublicStore(store);
    const categoryIndex = await loadCategoryIndex(store);
    projectStoreCategories(storeJson, categoryIndex);
    const project = (p) => projectProductCategories(projectPublicProduct(p), categoryIndex);

    // Plain JSON copies: what res.json would send, and safe to share between requests
    const data = JSON.parse(JSON.stringify({
        store: storeJson,
        products: products.map(project),
        trendingProducts: trending.map(project),
    }));
    return { storeId: store.id, data };
}

function remember(key, value) {
    entries.delete(key);
    entries.set(key, value);
    if (!keysByStore.has(value.storeId)) keysByStore.set(value.storeId, new Set());
    keysByStore.get(value.storeId).add(key);
    while (entries.size > MAX_ENTRIES) {
        const oldest = entries.keys().next().value;
        forgetKey(oldest);
    }
}

function forgetKey(key) {
    const e = entries.get(key);
    entries.delete(key);
    if (e && keysByStore.has(e.storeId)) {
        const set = keysByStore.get(e.storeId);
        set.delete(key);
        if (!set.size) keysByStore.delete(e.storeId);
    }
}

async function get(key, where) {
    const ttl = ttlMs();
    if (ttl > 0) {
        const hit = entries.get(key);
        if (hit && Date.now() - hit.at < ttl) {
            entries.delete(key); entries.set(key, hit); // most recently used last
            return hit;
        }
        if (loading.has(key)) return loading.get(key);
    }
    const gen = generation;
    const p = loadFromDb(where).then((result) => {
        const value = { at: Date.now(), storeId: result.storeId, data: result.data || null, error: result.error || null };
        const tooBig = value.data && value.data.products.length > MAX_PRODUCTS_TO_CACHE;
        if (ttl > 0 && gen === generation && !tooBig) remember(key, value);
        return value;
    }).finally(() => { if (loading.get(key) === p) loading.delete(key); });
    if (ttl > 0) loading.set(key, p);
    return p;
}

/**
 * The public data for a store by slug or custom domain: { store, products, trendingProducts }.
 * Callers must not change what they get back (it is shared): copy before editing.
 * Throws StorefrontError(404 | 403).
 */
async function getStorefront({ slug = null, domain = null }) {
    let key; let where;
    if (domain) {
        const host = String(domain).toLowerCase();
        const lookup = host.startsWith('www.') ? host.slice(4) : host;
        key = `domain:${lookup}`;
        where = { customDomain: [lookup, `www.${lookup}`] };
    } else {
        const s = String(slug || '').toLowerCase();
        key = `slug:${s}`;
        where = { slug: s };
    }
    const value = await get(key, where);
    if (value.error) throw new StorefrontError(value.error.status, value.error.message);
    return value.data;
}

/** Forget one store (after a change to it, its products or categories). */
function clearStore(storeId) {
    if (!storeId) return;
    const keys = keysByStore.get(storeId);
    if (!keys) return;
    for (const k of [...keys]) forgetKey(k);
}

/** Forget everything (a change whose store is not known, or a plan / owner change). */
function clearAll() {
    generation += 1;
    entries.clear();
    keysByStore.clear();
    loading.clear();
}

// ── Clearing on change ───────────────────────────────────────────────────────────────────────────
let registered = false;

/** Add the clearing hooks once, at server start (index.js). */
function registerStorefrontCacheHooks() {
    if (registered) return;
    registered = true;
    const afterFinal = (options, fn) => {
        fn(); // now, and again after the commit, so a read between the two cannot keep old data
        if (options && options.transaction && typeof options.transaction.afterCommit === 'function') options.transaction.afterCommit(fn);
    };
    const storeIdOfWhere = (options) => {
        const v = options && options.where && options.where.storeId;
        return typeof v === 'string' ? v : null;
    };
    const watch = (Model, storeIdOf) => {
        if (!Model || typeof Model.addHook !== 'function') return;
        const one = (row, options) => afterFinal(options, () => { const id = storeIdOf(row); if (id) clearStore(id); else clearAll(); });
        const bulk = (options) => afterFinal(options, () => { const id = storeIdOfWhere(options); if (id) clearStore(id); else clearAll(); });
        for (const h of ['afterCreate', 'afterUpdate', 'afterDestroy', 'afterUpsert']) Model.addHook(h, 'storefrontCache', one);
        Model.addHook('afterBulkUpdate', 'storefrontCache', bulk);
        Model.addHook('afterBulkDestroy', 'storefrontCache', bulk);
        Model.addHook('afterBulkCreate', 'storefrontCache', (rows, options) => afterFinal(options, () => {
            const ids = new Set((rows || []).map(storeIdOf).filter(Boolean));
            if (!ids.size) clearAll(); else ids.forEach(clearStore);
        }));
    };
    watch(m('WaStore'), (s) => s && s.id);
    watch(m('WaProduct'), (p) => p && p.storeId);
    watch(m('WaCategory'), (c) => c && c.storeId);

    // The owner's plan decides whether the store is shown at all
    const User = m('User');
    const planFields = ['plan', 'planId', 'planStatus'];
    User.addHook('afterUpdate', 'storefrontCache', (u) => {
        const changed = typeof u.changed === 'function' ? u.changed() : false;
        if (Array.isArray(changed) && planFields.some((f) => changed.includes(f))) clearAll();
    });
    User.addHook('afterBulkUpdate', 'storefrontCache', (options) => {
        const attrs = (options && options.attributes) || {};
        if (planFields.some((f) => Object.prototype.hasOwnProperty.call(attrs, f))) clearAll();
    });
    const Plan = m('Plan');
    for (const h of ['afterCreate', 'afterUpdate', 'afterDestroy', 'afterBulkUpdate', 'afterBulkDestroy']) Plan.addHook(h, 'storefrontCache', () => clearAll());
}

module.exports = {
    getStorefront,
    clearStore,
    clearAll,
    registerStorefrontCacheHooks,
    StorefrontError,
    _entriesForTests: entries,
};
