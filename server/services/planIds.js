/**
 * Plan-ids migration helpers (stage 1).
 *
 * Accounts, orders, coupons and notifications have historically referenced a
 * subscription plan only by its name. These helpers resolve a stored name (or
 * id) to the actual Plan row the same way everywhere, so the dry run, the
 * backfill and the stage-2 reads all agree.
 *
 * Pure functions — no database access. Pass in the plans you loaded.
 */

// Normalise a plan name for matching: trim, NFC, collapse internal whitespace,
// lower-case. "Pro ", "pro", "PRO" all key to "pro".
const keyOf = (name) => String(name == null ? '' : name)
    .normalize('NFC')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();

// Looks like a UUID (so we can tell an id reference from a name reference).
const looksLikeId = (v) => typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

// Classify a Transaction.planName: 'store' / 'addon' line items vs a 'plan'
// purchase. Store:/Addon: are reserved prefixes (see plans.js rename guard).
const kindOfPlanName = (name) => {
    if (/^Store:/i.test(name || '')) return 'store';
    if (/^Addon:/i.test(name || '')) return 'addon';
    return 'plan';
};

/**
 * Build lookup indexes over a list of plans (model instances or raw rows).
 * @param {Array} plans
 * @returns {{ byId: Map, byExact: Map, byKey: Map<string, Array>, byAlias: Map<string, Array> }}
 */
const buildIndex = (plans = []) => {
    const byId = new Map();
    const byExact = new Map();
    const byKey = new Map();
    const byAlias = new Map();
    for (const p of plans) {
        if (!p) continue;
        byId.set(p.id, p);
        byExact.set(p.name, p);
        const k = keyOf(p.name);
        if (!byKey.has(k)) byKey.set(k, []);
        byKey.get(k).push(p);
        const aliases = Array.isArray(p.aliases) ? p.aliases : [];
        for (const a of aliases) {
            const ak = keyOf(a);
            if (!byAlias.has(ak)) byAlias.set(ak, []);
            byAlias.get(ak).push(p);
        }
    }
    return { byId, byExact, byKey, byAlias };
};

/**
 * Resolve a name-or-id reference to a plan, with a match reason.
 * Order: id → exact name → normalised name → alias. Returns match 'none' when
 * nothing matches (e.g. the "Free" sentinel, which has no plan row).
 * @param {string} ref  a plan id or a stored plan name
 * @param {Array|object} plansOrIndex  plans array, or an index from buildIndex
 * @returns {{ match: 'id'|'exact'|'normalised'|'alias'|'none', plan: object|null, ambiguous?: string[] }}
 */
const resolvePlan = (ref, plansOrIndex) => {
    const idx = (plansOrIndex && plansOrIndex.byId) ? plansOrIndex : buildIndex(plansOrIndex);
    if (ref == null || ref === '') return { match: 'none', plan: null };

    if (looksLikeId(ref) && idx.byId.has(ref)) return { match: 'id', plan: idx.byId.get(ref) };
    if (idx.byExact.has(ref)) return { match: 'exact', plan: idx.byExact.get(ref) };

    const k = keyOf(ref);
    const hits = idx.byKey.get(k) || [];
    if (hits.length === 1) return { match: 'normalised', plan: hits[0] };
    if (hits.length > 1) return { match: 'normalised', plan: hits[0], ambiguous: hits.map((p) => p.name) };

    const aliasHits = idx.byAlias.get(k) || [];
    if (aliasHits.length === 1) return { match: 'alias', plan: aliasHits[0] };
    if (aliasHits.length > 1) return { match: 'alias', plan: aliasHits[0], ambiguous: aliasHits.map((p) => p.name) };

    return { match: 'none', plan: null };
};

/** Convenience: the resolved plan id, or null when unmatched. */
const planIdOf = (ref, plansOrIndex) => {
    const r = resolvePlan(ref, plansOrIndex);
    return r.plan ? r.plan.id : null;
};

module.exports = { keyOf, looksLikeId, kindOfPlanName, buildIndex, resolvePlan, planIdOf };
