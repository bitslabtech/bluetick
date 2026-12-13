/**
 * Plans kept in memory (plan section 3.6, Phase 3 batch 6).
 *
 * There are only a handful of plans, yet every plan lookup (getAccountPlan, resolvePlanForUser) read
 * them from the database: by id, or all of them when the account had no planId (public vCard, public
 * store, media usage, store SEO). The rows are now loaded once and kept for PLAN_CACHE_MS.
 *
 * Callers get fresh Plan instances built from the cached rows, so a caller that changes its copy never
 * changes another caller's. Any change made through the Plan model clears the cache (also after commit).
 *
 * PLAN_CACHE_MS: TTL in ms (default 60000; 0 turns the cache off). Off under Jest (NODE_ENV=test).
 */
const Plan = require('../models/Plan');

const ttlMs = () => {
    const raw = process.env.PLAN_CACHE_MS;
    if (raw !== undefined && raw !== '') return Math.max(0, parseInt(raw, 10) || 0);
    return process.env.NODE_ENV === 'test' ? 0 : 60000;
};

let rows = null;
let loadedAt = 0;
let loading = null;

function clearPlanCache() { rows = null; loadedAt = 0; loading = null; }

const toRow = (p) => (p && typeof p.get === 'function' ? p.get({ plain: true }) : p);
const build = (row) => (row && typeof Plan.build === 'function' ? Plan.build(structuredClone(row), { isNewRecord: false, raw: true }) : row);

async function planRows() {
    const ttl = ttlMs();
    if (ttl <= 0) return null;
    if (rows && Date.now() - loadedAt < ttl) return rows;
    if (!loading) {
        const p = Plan.findAll().then((found) => {
            if (loading === p) { rows = found.map(toRow); loadedAt = Date.now(); }
            return found.map(toRow);
        }).finally(() => { if (loading === p) loading = null; });
        loading = p;
    }
    return loading;
}

/** Every plan, as Plan instances. */
async function getPlans() {
    const r = await planRows();
    if (!r) return Plan.findAll();
    return r.map(build);
}

/** One plan by id, as a Plan instance, or null. */
async function getPlanById(id) {
    if (!id) return null;
    const r = await planRows();
    if (!r) return Plan.findByPk(id);
    const row = r.find((x) => String(x.id) === String(id));
    return row ? build(row) : null;
}

// Clear on every change made through the model. (Guarded so tests that stub the Plan model still load.)
if (typeof Plan.addHook === 'function') {
    const afterCommitToo = (options, fn) => { fn(); options?.transaction?.afterCommit?.(fn); };
    for (const hook of ['afterSave', 'afterUpdate', 'afterDestroy', 'afterBulkUpdate', 'afterBulkDestroy', 'afterBulkCreate']) {
        Plan.addHook(hook, 'planCacheClear', (arg1, arg2) => afterCommitToo(arg2 && arg2.transaction ? arg2 : arg1, clearPlanCache));
    }
}

module.exports = { getPlans, getPlanById, clearPlanCache };
