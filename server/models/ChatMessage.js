const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/database');
const Conversation = require('./Conversation');

const ChatMessage = sequelize.define('ChatMessage', {
    id: {
        type: DataTypes.UUID,
        defaultValue: DataTypes.UUIDV4,
        primaryKey: true
    },
    conversationId: {
        type: DataTypes.UUID,
        allowNull: false
    },
    // Meta Message ID
    messageId: {
        type: DataTypes.STRING,
        allowNull: true,
        unique: true
    },
    direction: {
        type: DataTypes.ENUM('INBOUND', 'OUTBOUND'),
        allowNull: false
    },
    type: {
        type: DataTypes.STRING, // text, image, template, document, etc.
        defaultValue: 'text'
    },
    body: {
        type: DataTypes.TEXT,
        allowNull: true
    },
    status: {
        type: DataTypes.STRING, // sent, delivered, read, failed
        defaultValue: 'sent'
    },
    errorMessage: {
        type: DataTypes.TEXT,
        allowNull: true,
        comment: 'Why an outbound message failed (Meta error, or blocked API-to-API send). Shown under the bubble.'
    },
    mediaUrl: {
        // TEXT, not STRING: signed WhatsApp/CDN media URLs routinely exceed the
        // default VARCHAR(255) and were being silently truncated (#31).
        type: DataTypes.TEXT,
        allowNull: true
    },
    timestamp: {
        type: DataTypes.DATE,
        defaultValue: DataTypes.NOW
    },
    templateData: {
        type: DataTypes.JSONB,
        allowNull: true,
        comment: 'Stores the exact payload sent (name, components) to render templates accurately in chat UI'
    },
    referral: {
        type: DataTypes.JSONB,
        allowNull: true,
        comment: 'CTWA referral data from Meta (source_id, headline, image_url, etc.) if message originated from a WhatsApp Ad'
    },
    source: {
        type: DataTypes.STRING,
        allowNull: true
    }
}, {
    timestamps: true,
    indexes: [
        // (conversationId) was replaced by (conversationId, timestamp) in migrations 0005/0007
        { fields: ['conversationId', 'timestamp'], name: 'chat_messages_conversation_id_timestamp' }
        // NOTE (#31): no explicit index on messageId here — the column's `unique: true`
        // above already creates a unique index that serves webhook lookups. A second
        // plain index would just duplicate it.
    ]
});

// Relationships
Conversation.hasMany(ChatMessage, { foreignKey: 'conversationId', as: 'messages' });
ChatMessage.belongsTo(Conversation, { foreignKey: 'conversationId' });

module.exports = ChatMessage;
