'use strict';
/**
 * Store view counter (database plan, Phase 4.4c).
 *
 * POST /api/wastore/public/:slug/view used to read the store and add 1 to its views on every
 * visit (2 queries, and the add also changed the store's updatedAt). Views are now added up in
 * memory and written once a minute in one statement for all stores seen. The total is the same;
 * store analytics shows it up to a minute later. Each server process keeps its own counts, so
 * several processes still add up correctly. On shutdown (SIGTERM) the counts are written first.
 */
const { sequelize } = require('../config/database');

const FLUSH_MS = 60 * 1000;
const pending = new Map(); // storeId → views not yet written
let timer = null;

/** Count one view of a store (by its id). */
function countView(storeId) {
    if (!storeId) return;
    pending.set(storeId, (pending.get(storeId) || 0) + 1);
}

/** Write the counted views: one UPDATE for all stores. Counts that fail to write are kept. */
async function flush() {
    if (pending.size === 0) return 0;
    const batch = [...pending];
    pending.clear();
    const values = batch.map((_, i) => `(:id${i}::uuid, :n${i}::integer)`).join(', ');
    const replacements = {};
    batch.forEach(([id, n], i) => { replacements[`id${i}`] = id; replacements[`n${i}`] = n; });
    try {
        await sequelize.query(
            `UPDATE "WaStores" AS s SET "views" = COALESCE(s."views", 0) + v.n FROM (VALUES ${values}) AS v(id, n) WHERE s.id = v.id`,
            { replacements }
        );
        return batch.length;
    } catch (err) {
        for (const [id, n] of batch) pending.set(id, (pending.get(id) || 0) + n);
        console.error('[STORE VIEWS] Could not write view counts:', err.message);
        return 0;
    }
}

/** Start the once-a-minute write and the write on shutdown (called once from index.js). */
function start() {
    if (timer) return;
    timer = setInterval(() => { flush().catch(() => {}); }, FLUSH_MS);
    if (timer.unref) timer.unref();
    process.once('SIGTERM', () => {
        const done = () => process.exit(0);
        Promise.race([flush(), new Promise((r) => setTimeout(r, 3000))]).then(done, done);
    });
}

module.exports = { countView, flush, start, _pendingForTests: pending };
