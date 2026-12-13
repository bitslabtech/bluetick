const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/database');

const Contact = sequelize.define('Contact', {
    id: {
        type: DataTypes.UUID,
        defaultValue: DataTypes.UUIDV4,
        primaryKey: true
    },
    name: {
        type: DataTypes.STRING,
        allowNull: false
    },
    phone: {
        type: DataTypes.STRING,
        allowNull: false
        // unique: true  <-- REMOVED: Contacts should be unique per User, not global.
    },
    email: {
        type: DataTypes.STRING
    },
    tags: {
        type: DataTypes.ARRAY(DataTypes.STRING),
        defaultValue: []
    },
    labels: {
        type: DataTypes.JSON, // Storing full label objects {id, name, color}
        defaultValue: []
    },
    status: {
        type: DataTypes.STRING,
        allowNull: true,
        defaultValue: 'New',
        comment: 'Contact WhatsApp verification state. "New" = added but no message sent yet (orange). "Active" = at least one message successfully accepted by Meta (green). "Not on WhatsApp" = Meta returned error 131026 (red).'
    },
    userId: {
        type: DataTypes.UUID,
        allowNull: false
    },
    createdById: {
        type: DataTypes.UUID,
        allowNull: true,
        comment: 'Tracks the specific team member who created this resource'
    },
    ctwaSource: {
        type: DataTypes.JSONB,
        allowNull: true,
        comment: 'Stores origin ad referral data (e.g. source_id, headline) if contact was created via a Click to WhatsApp Ad'
    },
    tagExpiry: {
        type: DataTypes.JSONB,
        allowNull: true,
        defaultValue: null,
        comment: 'Maps tag names to their expiry ISO timestamps. e.g. { "Flash_Sale": "2026-06-24T12:00:00Z" }. Null means all tags are permanent.'
    }
}, {
    timestamps: true,
    // Indexes live in the migrations (0003 unique (userId, phone); 0005, 0006). The plain (userId) and
    // (userId, phone) indexes declared here before were dropped in 0007: the unique index covers both.
    indexes: []
});

module.exports = Contact;
