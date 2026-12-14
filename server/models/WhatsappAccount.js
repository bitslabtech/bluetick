const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/database');
const { encryptedAttribute } = require('../utils/secretBox');

// One WhatsApp Business number per account owner (database plan, Phase 5a).
//
// A copy kept in step with the old columns (Settings manual keys, then the Facebook sign-up fields
// on Users) by services/whatsappAccounts.js since 5a.1. Since 5a.2 sending credentials
// (services/outbound/credentials.js) and the webhook's number lookup read it.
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
        allowNull: true // empty while a Facebook sign-up has a token and a WABA but no number yet (migration 0010)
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
