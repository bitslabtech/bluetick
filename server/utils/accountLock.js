/**
 * Per-account serialization for "count-then-write" limit checks (#45).
 *
 * Some limits can't be enforced by a single atomic UPDATE (e.g. team seats: we must COUNT members
 * then convert a different row into a member). Running the count and the write under a Postgres
 * transaction-scoped advisory lock keyed on the account makes concurrent requests for the SAME
 * account serialize, so the limit can't be beaten by two simultaneous requests. Different accounts
 * never contend. The lock is released automatically when the transaction ends.
 */
const { sequelize } = require('../config/database');

/**
 * Run `fn(transaction)` while holding an advisory lock for `key`, inside a transaction.
 * @param {string} key  Stable identifier to lock on (e.g. the owner account id).
 * @param {(t: import('sequelize').Transaction) => Promise<any>} fn
 */
async function withAccountLock(key, fn) {
    return sequelize.transaction(async (t) => {
        // hashtext() maps the (uuid) key to a 32-bit int; pg_advisory_xact_lock holds it until the
        // transaction commits or rolls back. A namespace prefix avoids clashing with other locks.
        await sequelize.query('SELECT pg_advisory_xact_lock(hashtext(:k))', {
            replacements: { k: `acct-limit:${key}` },
            transaction: t,
        });
        return fn(t);
    });
}

module.exports = { withAccountLock };
