const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/database');
const WaStore = require('./WaStore');

/**
 * A quotation (estimate) an online-store owner prepares for a customer.
 * Always scoped to one store: every query filters by storeId, which the server sets from
 * a store the signed-in account owns. Totals are recalculated by the server on every save
 * (utils/quotationTotals.js); the client's numbers are never trusted.
 */
const WaQuotation = sequelize.define('WaQuotation', {
    id: {
        type: DataTypes.UUID,
        defaultValue: DataTypes.UUIDV4,
        primaryKey: true
    },
    storeId: {
        type: DataTypes.UUID,
        allowNull: false,
        references: { model: WaStore, key: 'id' }
    },
    createdBy: {
        type: DataTypes.UUID,
        allowNull: true,
        comment: 'The user (owner or team member) who created it'
    },
    seq: {
        type: DataTypes.INTEGER,
        allowNull: false,
        comment: 'Per-store running number; never reused, deleted quotes included'
    },
    number: {
        type: DataTypes.STRING(40),
        allowNull: false,
        comment: 'Display number, e.g. QT-0001'
    },
    status: {
        type: DataTypes.STRING(20),
        allowNull: false,
        defaultValue: 'draft',
        comment: 'draft | sent | accepted | rejected | expired | converted'
    },
    storeCustomerId: {
        type: DataTypes.UUID,
        allowNull: true,
        comment: 'Optional link to one of this store\'s StoreCustomers; the customer block below is a saved copy'
    },
    customer: {
        type: DataTypes.JSON,
        defaultValue: {},
        comment: '{ name, phone, email, address, state, gstin } as it was when the quote was saved'
    },
    items: {
        type: DataTypes.JSON,
        defaultValue: [],
        comment: 'Line items: { productId, name, sku, hsn, qty, unit, rate, discountPct, gstRate, taxableRate, discountAmount, amount }'
    },
    supplyType: {
        type: DataTypes.STRING(10),
        allowNull: false,
        defaultValue: 'intra',
        comment: 'intra = CGST + SGST, inter = IGST'
    },
    pricesIncludeTax: {
        type: DataTypes.BOOLEAN,
        defaultValue: false
    },
    applyRoundOff: {
        type: DataTypes.BOOLEAN,
        defaultValue: true
    },
    currency: {
        type: DataTypes.STRING(8),
        defaultValue: 'INR'
    },
    subtotal: { type: DataTypes.DECIMAL(14, 2), defaultValue: 0 },
    discountTotal: { type: DataTypes.DECIMAL(14, 2), defaultValue: 0 },
    taxTotal: { type: DataTypes.DECIMAL(14, 2), defaultValue: 0 },
    taxBreakup: {
        type: DataTypes.JSON,
        defaultValue: [],
        comment: '[{ type: CGST|SGST|IGST, rate, gstRate, taxable, amount }]'
    },
    roundOff: { type: DataTypes.DECIMAL(14, 2), defaultValue: 0 },
    grandTotal: { type: DataTypes.DECIMAL(14, 2), defaultValue: 0 },
    issueDate: {
        type: DataTypes.DATEONLY,
        allowNull: false
    },
    validUntil: {
        type: DataTypes.DATEONLY,
        allowNull: true
    },
    notes: { type: DataTypes.TEXT },
    terms: { type: DataTypes.TEXT }
}, {
    timestamps: true,
    paranoid: true, // soft delete (deletedAt)
    indexes: [
        { unique: true, fields: ['storeId', 'seq'] },
        { fields: ['storeId', 'status'] },
        { fields: ['storeId', 'createdAt'] }
    ]
});

module.exports = WaQuotation;
