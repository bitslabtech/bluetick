const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/database');

const SystemNotification = sequelize.define('SystemNotification', {
    id: {
        type: DataTypes.UUID,
        defaultValue: DataTypes.UUIDV4,
        primaryKey: true
    },
    recipient: {
        type: DataTypes.STRING,
        allowNull: false,
        defaultValue: 'All Users'
    },
    type: {
        type: DataTypes.ENUM('Info', 'Success', 'Warning', 'Error'),
        defaultValue: 'Info'
    },
    title: {
        type: DataTypes.STRING,
        allowNull: false
    },
    message: {
        type: DataTypes.TEXT,
        allowNull: false
    },
    target: {
        type: DataTypes.STRING, // e.g. "Single User", "All Users" - for UI display
        defaultValue: 'All Users'
    },
    // Plan-ids migration (stage 1): for plan-targeted notifications (target
    // "Plan: X"), the id of that plan. Backfilled from the name; stage 2 reads
    // this with the "Plan: X" string as fallback.
    targetPlanId: {
        type: DataTypes.UUID,
        allowNull: true,
        comment: 'Plan-ids migration: id of the plan for a "Plan: X" targeted notification'
    },
    buttonName: {
        type: DataTypes.STRING,
        allowNull: true
    },
    buttonUrl: {
        type: DataTypes.STRING,
        allowNull: true
    },
    status: {
        type: DataTypes.STRING,
        defaultValue: 'Sent'
    }
});

module.exports = SystemNotification;
