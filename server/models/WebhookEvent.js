const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/database');

/**
 * Durable inbox for incoming webhook events (#10).
 *
 * The WhatsApp webhook must reply 200 within ~20s, so it used to ack and then process in the
 * background — if the process crashed or restarted mid-processing, Meta never resends and the
 * event was lost. We now persist each verified event here BEFORE acking, process it, then mark it
 * done. A sweeper reprocesses anything left PENDING (e.g. after a crash), and reprocessing is safe
 * because inbound handling is idempotent (messages are deduplicated by messageId and all
 * side-effects run only for a newly-created message).
 *
 * PII note: payload holds the raw event (phone numbers, message text). It is cleared as soon as the
 * event is DONE (we never reprocess a DONE event), and old rows are pruned by the sweeper.
 */
const WebhookEvent = sequelize.define('WebhookEvent', {
    id: {
        type: DataTypes.UUID,
        defaultValue: DataTypes.UUIDV4,
        primaryKey: true,
    },
    source: {
        type: DataTypes.STRING(32),
        allowNull: false,
        defaultValue: 'whatsapp',
    },
    // sha256 of the raw request body — deduplicates Meta's redeliveries of the same event.
    eventHash: {
        type: DataTypes.STRING(64),
        allowNull: false,
        unique: true,
    },
    // The :userId from the webhook path (before dynamic phone_number_id/WABA resolution).
    routeUserId: {
        type: DataTypes.STRING,
        allowNull: true,
    },
    // The raw event body, needed to (re)process. Cleared once status = DONE.
    payload: {
        type: DataTypes.JSONB,
        allowNull: true,
    },
    status: {
        type: DataTypes.ENUM('PENDING', 'DONE', 'FAILED'),
        allowNull: false,
        defaultValue: 'PENDING',
    },
    attempts: {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 0,
    },
    lastError: {
        type: DataTypes.TEXT,
        allowNull: true,
    },
    processedAt: {
        type: DataTypes.DATE,
        allowNull: true,
    },
}, {
    indexes: [
        { fields: ['status'] },
        { fields: ['createdAt'] },
    ],
});

module.exports = WebhookEvent;
