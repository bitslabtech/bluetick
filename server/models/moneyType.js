const { DataTypes } = require('sequelize');

// A money (or percentage) column kept as NUMERIC(12,2) in Postgres (database plan, Phase 5.3, migration 0013).
// Spread it into the attribute: `amount: { ...moneyType('amount'), allowNull: false }`.
// Postgres hands NUMERIC back as text ("799.00"); the getter gives the same plain number the old FLOAT columns did,
// so no route or screen has to change. The database keeps exactly two decimals; before, sums drifted (0.1 + 0.2).
function moneyType(name) {
    return {
        type: DataTypes.DECIMAL(12, 2),
        get() {
            const v = this.getDataValue(name);
            return v === null || v === undefined ? v : Number(v);
        }
    };
}

module.exports = { moneyType };
