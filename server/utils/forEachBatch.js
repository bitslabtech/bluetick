const { Op } = require('sequelize');

/**
 * Walk a table in id order, a batch at a time, so background jobs never hold every row in
 * memory (#48). Keyset paging (id > last seen), not OFFSET, so rows the handler updates or
 * removes from the filter can't make later rows get skipped.
 */
async function forEachBatch(Model, { where = {}, attributes, batchSize = 500 }, handler) {
    let lastId = null;
    for (;;) {
        const rows = await Model.findAll({
            where: lastId === null ? where : { [Op.and]: [where, { id: { [Op.gt]: lastId } }] },
            attributes,
            order: [['id', 'ASC']],
            limit: batchSize,
        });
        if (rows.length === 0) return;
        lastId = rows[rows.length - 1].id;
        await handler(rows);
        if (rows.length < batchSize) return;
    }
}

module.exports = { forEachBatch };
