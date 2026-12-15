// Database plan, Phase 5.1: one counter per store and order kind, so two sales at the same moment never get the same number.
//
// Order numbers were COUNT(*) + the store's starting number. POS sales (routes/wastore.js, POST .../orders/pos) did that
// with no lock, so two at once got the same POS-1005; deleting an order also made its number come back.
// services/storeCounters.js now takes the next number from this table inside the order's own transaction (a number is
// never skipped when the sale fails, which tax invoice series need). A counter row is created on first use, starting at
// the store's current order count of that kind, so numbering continues exactly where it is today.
//
//   kind   'online' or 'pos' (the WaOrders.source values)
//   value  how many numbers have been given out; the number shown is the store's starting number + value - 1
//
// New empty table, deleted with its store. Undo: `down` drops it (the orders keep their numbers).
module.exports = {
    async up({ context: { sequelize } }) {
        await sequelize.query(`
            CREATE TABLE IF NOT EXISTS "WaStoreCounters" (
                "storeId" UUID NOT NULL REFERENCES "WaStores" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
                "kind" VARCHAR(16) NOT NULL,
                "value" INTEGER NOT NULL,
                "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL,
                PRIMARY KEY ("storeId", "kind")
            )`);
    },
    async down({ context: { sequelize } }) {
        await sequelize.query(`DROP TABLE IF EXISTS "WaStoreCounters"`);
    },
};
