const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/database');

/**
 * WaCategory — a store's categories and subcategories, with fixed IDs.
 *
 * A subcategory is a row with parentId set. Products point here with WaProduct.categoryId and
 * WaProduct.subCategoryIds. The name is only a label: renaming keeps the id, and the slug
 * (used in the category page URL) is kept unless the owner changes it.
 *
 * Stage 1 (Dec 2026): rows are built from the store's name-based fields (WaStore.categories,
 * categoryImages, hiddenCategories, categoryDetails, subcategories and the products' names) by
 * services/storeCategories.js. Those fields are still what the app reads; see
 * commands/migrateCategoryIds.js for converting existing stores.
 *
 * Stage 3: for a converted store the owner edits these rows by id (services/storeCategoryEdits.js),
 * and the name fields are rewritten from them. The category page URL is /category/<slug>.
 */
const WaCategory = sequelize.define('WaCategory', {
    id: {
        type: DataTypes.UUID,
        defaultValue: DataTypes.UUIDV4,
        primaryKey: true,
    },
    storeId: {
        type: DataTypes.UUID,
        allowNull: false,
    },
    parentId: {
        type: DataTypes.UUID,
        allowNull: true,
        comment: 'Set for a subcategory: the id of its parent category',
    },
    name: {
        type: DataTypes.STRING,
        allowNull: false,
    },
    slug: {
        type: DataTypes.STRING,
        allowNull: false,
        comment: 'URL part, unique among siblings in the store; kept when the category is renamed',
    },
    image: {
        type: DataTypes.TEXT,
        allowNull: true,
    },
    description: {
        type: DataTypes.TEXT,
        allowNull: true,
    },
    metaTitle: {
        type: DataTypes.STRING,
        allowNull: true,
    },
    metaDesc: {
        type: DataTypes.TEXT,
        allowNull: true,
    },
    hidden: {
        type: DataTypes.BOOLEAN,
        defaultValue: false,
    },
    position: {
        type: DataTypes.INTEGER,
        defaultValue: 0,
    },
    aliases: {
        type: DataTypes.JSON,
        defaultValue: [],
        comment: 'Earlier names of this category, so old links and saved names still find it after a rename',
    },
}, {
    timestamps: true,
    indexes: [
        { fields: ['storeId'] },
        { fields: ['parentId'] },
    ],
});

module.exports = WaCategory;
