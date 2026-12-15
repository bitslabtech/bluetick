const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/database');
const { moneyType } = require('./moneyType');
const User = require('./User'); // Import User for association if needed later

const Transaction = sequelize.define('Transaction', {
    id: {
        type: DataTypes.UUID,
        defaultValue: DataTypes.UUIDV4,
        primaryKey: true
    },
    userId: {
        type: DataTypes.UUID,
        allowNull: false
    },
    amount: {
        ...moneyType('amount'),
        allowNull: false
    },
    currency: {
        type: DataTypes.STRING,
        defaultValue: 'INR'
    },
    planName: {
        type: DataTypes.STRING,
        allowNull: false
    },
    // Plan-ids migration (stage 1). planId: id of the plan this transaction is
    // for, when kind === 'plan'; null for store/addon/topup line items or when
    // the name matched no plan. kind: what the planName string represents.
    // History is immutable — planName is never rewritten (user decision #3).
    planId: {
        type: DataTypes.UUID,
        allowNull: true,
        comment: 'Plan-ids migration: id of the plan for kind=plan; null otherwise'
    },
    kind: {
        type: DataTypes.STRING,
        allowNull: true,
        comment: "What planName represents: 'plan' | 'store' | 'addon' | 'topup'"
    },
    status: {
        type: DataTypes.STRING, // 'COMPLETED', 'FAILED', 'PENDING'
        defaultValue: 'COMPLETED'
    },
    razorpayOrderId: {
        type: DataTypes.STRING,
        allowNull: true
    },
    razorpayPaymentId: {
        type: DataTypes.STRING,
        allowNull: true
    },
    paymentGateway: {
        type: DataTypes.STRING,
        allowNull: true
    },
    transactionReference: {
        type: DataTypes.STRING,
        allowNull: true
    },
    couponCode: {
        type: DataTypes.STRING,
        allowNull: true
    },
    discountApplied: {
        ...moneyType('discountApplied'),
        defaultValue: 0
    },
    // ── Identity Snapshot ──────────────────────────────────────────────
    // Captured at the moment of purchase. Preserved forever for audit,
    // tax, and legal purposes even if the user account is later deleted.
    // (Standard practice: Stripe, Razorpay, PayPal all do this.)
    userName: {
        type: DataTypes.STRING,
        allowNull: true,
        comment: 'User full name at the time of purchase — frozen for audit trail'
    },
    userEmail: {
        type: DataTypes.STRING,
        allowNull: true,
        comment: 'User email at the time of purchase — frozen for audit trail'
    },
    userPhone: {
        type: DataTypes.STRING,
        allowNull: true,
        comment: 'User phone at the time of purchase — frozen for audit trail'
    },
    isRead: {
        type: DataTypes.BOOLEAN,
        defaultValue: false,
        comment: 'Whether the superadmin has seen this transaction'
    },
    manualPaymentRef: {
        type: DataTypes.STRING,
        allowNull: true,
        comment: 'UTR/reference number provided by user for bank transfer payment'
    },
    manualPaymentNote: {
        type: DataTypes.TEXT,
        allowNull: true,
        comment: 'Optional note from user for manual payment (e.g. payment details)'
    },
    paymentScreenshotUrls: {
        type: DataTypes.JSON,
        allowNull: true,
        defaultValue: [],
        comment: 'Array of URLs for the payment proof screenshots uploaded by user (up to 3)'
    },
    billingInterval: {
        type: DataTypes.STRING,
        allowNull: true,
        comment: "Billing interval selected by user: 'month', 'half-year', 'year', or null for lifetime/one-time"
    },
    upgradeCredit: {
        ...moneyType('upgradeCredit'),
        allowNull: true,
        defaultValue: 0,
        comment: 'Pro-rated credit deducted from price when user upgrades from an existing active plan'
    },
    shortId: {
        type: DataTypes.STRING(16),
        allowNull: true,
        unique: true,
        comment: 'Short random human-readable reference ID shown to user (e.g. A3X7K2M). Non-sequential, unambiguous alphabet, DB-unique enforced.'
    },
    itemRef: {
        type: DataTypes.STRING(80),
        allowNull: true,
        comment: "What this order buys, by id, e.g. 'addon:<uuid>'. Verify and recovery match on this, not on the display name."
    }

}, {
    timestamps: true
});

// Plan-ids migration (stage 1): stamp every new transaction with its kind
// ('plan' | 'store' | 'addon') and, for a plan purchase, the plan's id. The
// planName string is never changed (history is immutable, user decision #3).
// Best-effort; a lookup failure never blocks recording the transaction.
Transaction.addHook('beforeCreate', async (txn) => {
    try {
        const { kindOfPlanName, planIdOf } = require('../services/planIds');
        if (txn.kind == null) txn.kind = kindOfPlanName(txn.planName || '');
        if (txn.planId == null && txn.kind === 'plan' && txn.planName) {
            const Plan = require('./Plan');
            const plans = await Plan.findAll({ attributes: ['id', 'name', 'aliases'], raw: true });
            txn.planId = planIdOf(txn.planName, plans);
        }
    } catch (err) {
        console.error('[planIds] Transaction id/kind sync skipped:', err.message);
    }
});

module.exports = Transaction;
