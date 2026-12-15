// Order numbers for a store's online and POS orders (database plan, Phase 5.1, migration 0012).
//
// nextOrderNumber() gives the next number in one statement: the counter row is created on first use at the
// store's current count of that kind, then raised by one. Concurrent callers queue on the row lock, so two
// sales at the same moment get different numbers. Pass the order's transaction: if the sale fails and rolls
// back, the number is not used up (no gaps in the series).
const { sequelize } = require('../config/database');
require('../models/WaStoreCounter');

const KINDS = ['online', 'pos'];

/** How many numbers of this kind the store has given out, including this call (1 for the first order). */
async function nextSequence(storeId, kind, transaction) {
    if (!KINDS.includes(kind)) throw new Error(`Unknown order kind: ${kind}`);
    const [rows] = await sequelize.query(
        `INSERT INTO "WaStoreCounters" ("storeId", "kind", "value", "updatedAt")
         VALUES (:storeId, :kind, (SELECT COUNT(*)::int FROM "WaOrders" WHERE "storeId" = :storeId AND "source" = :kind) + 1, NOW())
         ON CONFLICT ("storeId", "kind") DO UPDATE SET "value" = "WaStoreCounters"."value" + 1, "updatedAt" = NOW()
         RETURNING "value"`,
        { replacements: { storeId, kind }, transaction });
    return rows[0].value;
}

/** The order number to show: prefix + (starting number + sequence - 1), padded to 4 digits like before. */
async function nextOrderNumber(storeId, kind, { prefix, startSeq }, transaction) {
    const seq = await nextSequence(storeId, kind, transaction);
    return `${prefix}${String(seq - 1 + startSeq).padStart(4, '0')}`;
}

/**
 * Run a SERIALIZABLE transaction again when Postgres cancels it because another one touched the same rows
 * (error 40001). Up to 3 tries; any other error is thrown at once.
 */
async function retryOnSerializationFailure(run, tries = 3) {
    for (let attempt = 1; ; attempt++) {
        try { return await run(); }
        catch (err) {
            const code = err?.parent?.code || err?.original?.code || err?.code;
            if (code !== '40001' || attempt >= tries) throw err;
        }
    }
}

module.exports = { nextSequence, nextOrderNumber, retryOnSerializationFailure };
