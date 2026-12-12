// Sum a column per UTC calendar day inside the database, for dashboard graphs (#48).
// Returns [{ day: 'YYYY-MM-DD', total: '123' }].
async function dailyTotals(Model, column, where) {
    const { fn, col, literal } = Model.sequelize;
    const day = literal(`to_char("createdAt" AT TIME ZONE 'UTC', 'YYYY-MM-DD')`);
    return Model.findAll({
        attributes: [[day, 'day'], [fn('sum', col(column)), 'total']],
        where,
        group: [day],
        raw: true,
    });
}

module.exports = { dailyTotals };
