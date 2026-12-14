const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/database');
const { encryptedAttribute } = require('../utils/secretBox');

// One WhatsApp Business number per account owner (database plan, Phase 5a).
//
// Release 1 (5a.1): a copy kept in step with the old columns (Settings manual keys, then the
// Facebook sign-up fields on Users) by services/whatsappAccounts.js. Nothing reads it yet.
// Columns, indexes and the foreign key come from migration 0008.
const WhatsappAccount = sequelize.define('WhatsappAccount', {
    id: {
        type: DataTypes.UUID,
        defaultValue: DataTypes.UUIDV4,
        primaryKey: true
    },
    ownerId: {
        type: DataTypes.UUID,
        allowNull: false
    },
    // 'settings' = manual keys (Settings), 'user' = Facebook sign-up (Users)
    source: {
        type: DataTypes.STRING(16),
        allowNull: false
    },
    phoneNumberId: {
        type: DataTypes.STRING(500), // as long as the Settings column it is copied from
        allowNull: false
    },
    wabaId: {
        type: DataTypes.STRING(500), // as long as the Settings column it is copied from
        allowNull: true
    },
    accessToken: {
        type: DataTypes.TEXT,
        allowNull: false,
        // Encrypted at rest when TOKEN_ENCRYPTION_KEY is set, like the columns it is copied from
        ...encryptedAttribute('accessToken'),
    },
    webhookVerifyToken: {
        type: DataTypes.STRING,
        allowNull: true
    },
    displayPhoneNumber: {
        type: DataTypes.STRING,
        allowNull: true
    },
    // displayPhoneNumber with only its digits, for matching a number however it was typed
    phoneDigits: {
        type: DataTypes.STRING(32),
        allowNull: true
    },
    verifiedName: {
        type: DataTypes.STRING,
        allowNull: true
    },
    nameStatus: {
        type: DataTypes.STRING,
        allowNull: true
    },
    qualityRating: {
        type: DataTypes.STRING,
        allowNull: true
    },
    tier: {
        type: DataTypes.STRING,
        allowNull: true
    },
    accountAlert: {
        type: DataTypes.JSON,
        allowNull: true
    },
    conversations24h: {
        type: DataTypes.INTEGER,
        allowNull: true
    },
    conversationsFetchedAt: {
        type: DataTypes.DATE,
        allowNull: true
    }
}, {
    tableName: 'WhatsappAccounts'
});

module.exports = WhatsappAccount;
