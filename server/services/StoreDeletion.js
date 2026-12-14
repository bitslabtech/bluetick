/**
 * Deleting stores with everything in them (plan bug 5.1). Used by the owner's "Delete store" and by
 * account deletion (bug 5.2).
 *
 * The store tables point to "WaStores" with foreign keys that have no ON DELETE rule, so the store row
 * can only go once nothing points to it. Orders and quotations point to store customers (no foreign key,
 * but they are removed first all the same). Everything runs in one transaction: either the whole store
 * goes, or nothing does. Before this, the route removed products and categories, then failed on the
 * first order or customer, leaving a store with no products.
 *
 * Uploaded images are not deleted here (they may be reused from the Media Manager); account deletion
 * removes the account's files separately.
 */
const { sequelize } = require('../config/database');

// Children first. Every table with a storeId column (migrations/expected-schema.txt).
const STORE_TABLES = ['WaOrders', 'WaQuotations', 'StoreCustomers', 'WaStoreCoupons', 'WaProducts', 'WaCategories'];

/** How much a store holds, for the warning before deleting it. */
async function countStoreContents(storeId) {
    const [row] = await sequelize.query(
        `SELECT
            (SELECT count(*) FROM "WaProducts" WHERE "storeId" = :storeId)::int AS products,
            (SELECT count(*) FROM "WaOrders" WHERE "storeId" = :storeId)::int AS orders,
            (SELECT count(*) FROM "WaQuotations" WHERE "storeId" = :storeId)::int AS quotations,
            (SELECT count(*) FROM "StoreCustomers" WHERE "storeId" = :storeId)::int AS customers,
            (SELECT count(*) FROM "WaStoreCoupons" WHERE "storeId" = :storeId)::int AS coupons`,
        { replacements: { storeId }, type: sequelize.QueryTypes.SELECT });
    return row;
}

/**
 * Deletes the stores and all their rows. Returns the number of rows deleted per table.
 * Pass `transaction` to run inside the caller's; otherwise it opens its own. Throws on any failure
 * (and then nothing was deleted).
 */
async function deleteStores(storeIds, { transaction } = {}) {
    const ids = [...new Set((storeIds || []).filter(Boolean))];
    const deleted = Object.fromEntries([...STORE_TABLES, 'WaStores'].map((t) => [t, 0]));
    if (!ids.length) return deleted;

    const run = async (t) => {
        for (const table of STORE_TABLES) {
            const [, result] = await sequelize.query(`DELETE FROM "${table}" WHERE "storeId" IN (:ids)`,
                { replacements: { ids }, transaction: t });
            deleted[table] = result?.rowCount ?? 0;
        }
        const [, result] = await sequelize.query('DELETE FROM "WaStores" WHERE id IN (:ids)', { replacements: { ids }, transaction: t });
        deleted.WaStores = result?.rowCount ?? 0;
    };
    if (transaction) await run(transaction);
    else await sequelize.transaction(run);
    // Raw SQL skips model hooks: drop the deleted stores from the storefront cache (Phase 4.4a)
    const { clearStore } = require('./storefrontCache');
    const clear = () => ids.forEach(clearStore);
    clear();
    if (transaction && typeof transaction.afterCommit === 'function') transaction.afterCommit(clear);
    return deleted;
}

module.exports = { STORE_TABLES, countStoreContents, deleteStores };
