const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/database');
const WaStore = require('./WaStore'); 

const WaProduct = sequelize.define('WaProduct', {
    id: {
        type: DataTypes.UUID,
        defaultValue: DataTypes.UUIDV4,
        primaryKey: true
    },
    storeId: {
        type: DataTypes.UUID,
        allowNull: false,
        references: {
            model: WaStore,
            key: 'id'
        }
    },
    name: {
        type: DataTypes.STRING,
        allowNull: false
    },
    description: {
        type: DataTypes.TEXT
    },
    price: {
        type: DataTypes.DECIMAL(10, 2),
        allowNull: false,
        defaultValue: 0.00
    },
    compareAtPrice: {
        type: DataTypes.DECIMAL(10, 2),
        allowNull: true,
        comment: 'Regular/MRP price shown with strikethrough when a sale price is set. Null when product has no discount.'
    },
    taxRate: {
        type: DataTypes.DECIMAL(10, 2),
        allowNull: true,
        comment: 'Specific GST/Tax percentage for this product. Overrides global rate.'
    },
    imageUrls: {
        type: DataTypes.JSON,
        defaultValue: [],
        comment: 'Array of image URLs'
    },
    category: {
        type: DataTypes.STRING,
        allowNull: true
    },
    subCategories: {
        type: DataTypes.JSON,
        defaultValue: [],
        comment: 'Array of subcategory name strings. Products can belong to multiple subcategories.'
    },
    categoryId: {
        type: DataTypes.UUID,
        allowNull: true,
        comment: 'WaCategory id for category (kept in step with the name by services/storeCategories.js)',
    },
    subCategoryIds: {
        type: DataTypes.JSON,
        defaultValue: [],
        comment: 'WaCategory ids for subCategories, same order',
    },
    inStock: {
        type: DataTypes.BOOLEAN,
        defaultValue: true
    },
    isTrending: {
        type: DataTypes.BOOLEAN,
        defaultValue: false,
        comment: 'Flag to manually pin this product to the Trending Now section'
    },
    sku: {
        type: DataTypes.STRING,
        allowNull: true,
        comment: 'Stock Keeping Unit'
    },
    trackQuantity: {
        type: DataTypes.BOOLEAN,
        defaultValue: false,
        comment: 'Enable precise quantity tracking for this product'
    },
    stockQuantity: {
        type: DataTypes.INTEGER,
        defaultValue: 0,
        comment: 'Current stock quantity'
    },
    lowStockThreshold: {
        type: DataTypes.INTEGER,
        defaultValue: 5,
        comment: 'Threshold for low stock warning'
    },
    options: {
        type: DataTypes.JSON,
        defaultValue: [],
        comment: 'Array of { name: "Size", values: ["S", "M", "L"] }'
    },
    variants: {
        type: DataTypes.JSON,
        defaultValue: [],
        comment: 'Per-combination overrides: [{ combo: {Size:"L"}, price: 599, stock: 10 }]. Only combos that differ from base price/stock need an entry.'
    },
    wholesalePrice: {
        type: DataTypes.DECIMAL(10, 2),
        allowNull: true,
        comment: 'Special B2B wholesale price'
    },
    minWholesaleQty: {
        type: DataTypes.INTEGER,
        allowNull: true,
        comment: 'Minimum quantity to qualify for wholesale price'
    },
    slug: {
        type: DataTypes.STRING,
        allowNull: true,
        comment: 'SEO friendly URL slug'
    },
    metaTitle: {
        type: DataTypes.STRING,
        allowNull: true
    },
    metaDescription: {
        type: DataTypes.TEXT,
        allowNull: true
    },
    ogImage: {
        type: DataTypes.STRING,
        allowNull: true,
        comment: 'Social sharing image URL'
    }
}, {
    timestamps: true
});

module.exports = WaProduct;
