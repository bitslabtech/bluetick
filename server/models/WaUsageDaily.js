const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/database');

// Daily cost/volume snapshot copied from Meta's pricing_analytics so history
// outlives Meta's one-year lookback and the usage page loads without hitting Meta.
const WaUsageDaily = sequelize.define('WaUsageDaily', {
    id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
    userId: { type: DataTypes.UUID, allowNull: false },
    date: { type: DataTypes.DATEONLY, allowNull: false },
    pricingCategory: { type: DataTypes.STRING(40), allowNull: false, defaultValue: '' },
    pricingType: { type: DataTypes.STRING(40), allowNull: false, defaultValue: '' },
    country: { type: DataTypes.STRING(8), allowNull: false, defaultValue: '' },
    volume: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
    cost: { type: DataTypes.DECIMAL(14, 4), allowNull: false, defaultValue: 0 },
    currency: { type: DataTypes.STRING(8), allowNull: true },
    // Which WhatsApp account and number the row came from, so a reconnect to another account never mixes
    // or overwrites history. '' = rows saved before this was recorded (wabaId) / all numbers (phoneNumberId).
    wabaId: { type: DataTypes.STRING(40), allowNull: false, defaultValue: '' },
    phoneNumberId: { type: DataTypes.STRING(40), allowNull: false, defaultValue: '' },
    // When Meta's day bucket starts (Meta's days need not start at UTC midnight)
    periodStart: { type: DataTypes.DATE, allowNull: true }
}, {
    timestamps: true,
    indexes: [
        // Short explicit name: Postgres cuts names at 63 characters, and a cut auto-generated name makes
        // Sequelize try to create the index again on every start (42P07). The older index without the
        // account columns is dropped at startup (index.js) so two accounts' rows can coexist.
        { name: 'wa_usage_daily_account_day_uniq', unique: true, fields: ['userId', 'wabaId', 'phoneNumberId', 'date', 'pricingCategory', 'pricingType', 'country'] },
        { fields: ['userId', 'date'] }
    ]
});

module.exports = WaUsageDaily;
