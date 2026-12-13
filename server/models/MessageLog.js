const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/database');
const Message = require('./Message');

const MessageLog = sequelize.define('MessageLog', {
    id: {
        type: DataTypes.UUID,
        defaultValue: DataTypes.UUIDV4,
        primaryKey: true
    },
    messageId: {
        type: DataTypes.STRING,
        allowNull: true,
        unique: true // Meta Message ID
    },
    status: {
        type: DataTypes.STRING,
        defaultValue: 'PENDING'
    },
    phone: {
        type: DataTypes.STRING,
        allowNull: false
    },
    contactId: {
        type: DataTypes.UUID,
        allowNull: true
    },
    campaignId: {
        type: DataTypes.UUID,
        allowNull: false
    },
    error: {
        type: DataTypes.TEXT,
        allowNull: true
    },
    metaTimestamp: {
        // BIGINT, not STRING: this holds the Meta/WhatsApp event time as a Unix epoch
        // in SECONDS (every writer stores Math.floor(Date.now()/1000)); a numeric type
        // is the correct representation (#31). Sequelize returns BIGINT as a string in
        // JS, so existing string-based consumers keep working.
        type: DataTypes.BIGINT,
        allowNull: true
    },
    clickedButton: {
        type: DataTypes.STRING,
        allowNull: true
    },
    // ── 131049 Retry System ───────────────────────────────────────────────────
    // retryCount: how many retry attempts have been made (0 = never retried)
    retryCount: {
        type: DataTypes.INTEGER,
        defaultValue: 0,
        allowNull: false
    },
    // retryAfter: the earliest timestamp this log is eligible for its next retry
    retryAfter: {
        type: DataTypes.DATE,
        allowNull: true
    },
    // errorCode: the numeric Meta error code that caused failure (e.g. 131049)
    errorCode: {
        type: DataTypes.INTEGER,
        allowNull: true
    },
    // ── OPTION A: Inbox Payload Cache ────────────────────────────────────────
    // Stores a JSON snapshot of the rich template data (fullBody, richComponents,
    // contactName, templateName, templateLanguage) written by campaignProcessor.js
    // at send-time. webhook.js reads this when creating the ChatMessage on first
    // 'delivered' confirmation, so we don't need to reload the template at that point.
    inboxPayload: {
        type: DataTypes.TEXT,
        allowNull: true
    }
}, {
    timestamps: true,
    indexes: [
        // NOTE (#31): no explicit index on messageId here — the column's `unique: true`
        // above already creates a unique index for the webhook lookups. A second unique
        // index on the same column is a pure duplicate.
        // (campaignId) alone was dropped in migration 0007: (campaignId, updatedAt) covers it
        {
            fields: ['campaignId', 'updatedAt'] // live broadcast updates (GET /messages/:id/live)
        }
    ]
});

// Define Relationship
Message.hasMany(MessageLog, { foreignKey: 'campaignId' });
MessageLog.belongsTo(Message, { foreignKey: 'campaignId' });

module.exports = MessageLog;
