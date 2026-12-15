const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/database');
const { moneyType } = require('./moneyType');
const User = require('./User');

const NfcOrder = sequelize.define('NfcOrder', {
    id: { 
        type: DataTypes.UUID, 
        defaultValue: DataTypes.UUIDV4, 
        primaryKey: true 
    },
    userId: { 
        type: DataTypes.UUID, 
        allowNull: false,
        references: {
            model: User,
            key: 'id'
        }
    },
    productType: { 
        type: DataTypes.STRING, 
        allowNull: false 
    },
    quantity: { 
        type: DataTypes.INTEGER, 
        defaultValue: 1 
    },
    status: { 
        type: DataTypes.ENUM('pending', 'processing', 'shipped', 'delivered', 'cancelled'), 
        defaultValue: 'pending' 
    },
    shippingAddress: { 
        type: DataTypes.TEXT,
        allowNull: true
    },
    contactNumber: {
        type: DataTypes.STRING,
        allowNull: true
    },
    amount: { 
        ...moneyType('amount'),
        defaultValue: 0
    },
    paymentStatus: { 
        type: DataTypes.ENUM('pending', 'paid', 'failed'), 
        defaultValue: 'pending' 
    },
    paymentGateway: {
        type: DataTypes.STRING,
        allowNull: true
    },
    paymentId: {
        type: DataTypes.STRING,
        allowNull: true
    },
    paymentSessionId: {
        type: DataTypes.STRING,
        allowNull: true
    }
}, { 
    timestamps: true 
});

NfcOrder.belongsTo(User, { foreignKey: 'userId', as: 'user' });

module.exports = NfcOrder;
