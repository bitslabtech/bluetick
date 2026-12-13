// Find a row, or create it if there is none, safely when two requests do this at the same moment.
//
// The unique indexes from migration 0003 (one Settings row per user, one purchase per user and add-on,
// one contact per user and phone, one live conversation per user and phone) make the slower of two
// simultaneous creates fail instead of writing a duplicate. This catches that failure and returns the
// row the faster request made, so the caller carries on as if it had found it.
//
// Differences from Sequelize's own findOrCreate:
//   - `defaults` is the whole new row; `where` is not merged into it, so `where` may use operators such
//     as { phone: { [Op.in]: variants } }.
//   - No transaction is opened unless the caller passes one. Inside a caller's transaction the create
//     runs in a savepoint, because in Postgres a failed statement would otherwise abort the whole
//     transaction and the re-read would fail too.
//
// Returns [row, created], like findOrCreate. When `created` is false, apply any "update the existing
// row" logic the caller has.

function isUniqueViolation(err) {
    return !!err && (err.name === 'SequelizeUniqueConstraintError' || err.original?.code === '23505');
}

async function findOrCreateRow(Model, { where, defaults, transaction } = {}) {
    const opts = transaction ? { transaction } : {};
    const found = await Model.findOne({ where, ...opts });
    if (found) return [found, false];

    try {
        const row = transaction
            ? await Model.sequelize.transaction({ transaction }, (t) => Model.create(defaults, { transaction: t }))
            : await Model.create(defaults);
        return [row, true];
    } catch (err) {
        if (!isUniqueViolation(err)) throw err;
        const existing = await Model.findOne({ where, ...opts });
        if (!existing) throw err; // the clash was on some other unique key: a real error
        return [existing, false];
    }
}

module.exports = { findOrCreateRow, isUniqueViolation };
