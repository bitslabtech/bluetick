const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/database');

// Next order number per store and kind (database plan, Phase 5.1). Written only by services/storeCounters.js;
// table, key and foreign key come from migration 0012.
const WaStoreCounter = sequelize.define('WaStoreCounter', {
    storeId: { type: DataTypes.UUID, primaryKey: true },
    kind: { type: DataTypes.STRING(16), primaryKey: true },
    value: { type: DataTypes.INTEGER, allowNull: false }
}, { timestamps: true, createdAt: false });

module.exports = WaStoreCounter;
