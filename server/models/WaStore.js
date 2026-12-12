const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/database');
const { encryptedJsonAttribute } = require('../utils/secretBox');
const User = require('./User'); // Used for foreign key

const WaStore = sequelize.define('WaStore', {
    id: {
        type: DataTypes.UUID,
        defaultValue: DataTypes.UUIDV4,
        primaryKey: true
    },
    shortId: {
        type: DataTypes.STRING(12),
        unique: true,
        allowNull: true, // Allow null initially for existing rows, we'll backfill
        comment: 'Short unique ID for public URLs and storage paths'
    },
    userId: {
        type: DataTypes.UUID,
        allowNull: false,
        references: {
            model: User,
            key: 'id'
        }
    },
    slug: {
        type: DataTypes.STRING,
        allowNull: false,
        unique: true,
        comment: 'The URL path slug (e.g. domain.com/store/john-shoes)'
    },
    name: {
        type: DataTypes.STRING,
        allowNull: false
    },
    description: {
        type: DataTypes.TEXT
    },
    logo: {
        type: DataTypes.STRING // URL path
    },
    coverImage: {
        type: DataTypes.STRING // URL path
    },
    heroSlides: {
        type: DataTypes.JSON,
        defaultValue: [],
        comment: 'Array of { imageUrl, title, subtitle, ctaText } for the hero slider'
    },
    shoppableVideos: {
        type: DataTypes.JSON,
        defaultValue: [],
        comment: 'Array of { id, title, videoUrl, thumbnail, views, productId } for the vertical shoppable video slider'
    },
    shoppableVideosAutoSlide: {
        type: DataTypes.BOOLEAN,
        defaultValue: false,
        comment: 'Toggle auto-sliding for the shoppable videos slider on storefront'
    },
    showTrendingNow: {
        type: DataTypes.BOOLEAN,
        defaultValue: true,
        comment: 'Toggle to show or hide the Trending Now section on the storefront'
    },
    homepageSections: {
        type: DataTypes.JSON,
        defaultValue: [
            { id: 'topbar',      visible: true },
            { id: 'hero',        visible: true },
            { id: 'categories',  visible: true },
            { id: 'collections', visible: true },
            { id: 'videos',      visible: true },
            { id: 'trending',    visible: true },
            { id: 'products',    visible: true },
        ],
        comment: 'Ordered array of homepage section visibility config for the Visual Store Editor'
    },
    featuredCategories: {
        type: DataTypes.JSON,
        defaultValue: [],
        comment: 'Ordered array of category names to pin in the homepage Category Bar. Empty = show all.'
    },
    homepageCollections: {
        type: DataTypes.JSON,
        defaultValue: [],
        comment: 'Ordered array of category names to show as Collection rows on the homepage (each shows 8 products + View All card)'
    },
    collectionProducts: {
        type: DataTypes.JSON,
        defaultValue: {},
        comment: 'Map of collection name (category) to ordered array of product IDs'
    },
    whatsappNumber: {
        type: DataTypes.STRING,
        allowNull: false,
        comment: 'Formatted with country code. Used for checkout'
    },
    phone: {
        type: DataTypes.STRING,
        comment: 'General contact phone number'
    },
    email: {
        type: DataTypes.STRING,
        comment: 'Store contact email'
    },
    address: {
        type: DataTypes.STRING,
        comment: 'Street address'
    },
    customFooterText: {
        type: DataTypes.STRING,
        comment: 'Custom text to display in the footer, e.g. Bluetick.cloud a brand of Bitslab technologies'
    },
    city: {
        type: DataTypes.STRING
    },
    state: {
        type: DataTypes.STRING
    },
    country: {
        type: DataTypes.STRING
    },
    pincode: {
        type: DataTypes.STRING,
        comment: 'Store location PIN or postal code'
    },
    currency: {
        type: DataTypes.STRING,
        defaultValue: 'INR'
    },
    themeId: {
        type: DataTypes.STRING,
        defaultValue: 'vogue',
        comment: 'vogue, cyber, glow, luxe, crave, nordic, fresh, pulse, professional'
    },
    themeCustomizations: {
        type: DataTypes.JSON,
        defaultValue: {},
        comment: 'Overrides for colors, fonts, etc.'
    },
    gridColumns: {
        type: DataTypes.JSON,
        defaultValue: { desktop: 4, mobile: 2 },
        comment: 'Number of product columns: { desktop: 2-6, mobile: 1-3 }'
    },
    showCrossSells: {
        type: DataTypes.BOOLEAN,
        defaultValue: true,
        comment: 'Show cross-sell / you-may-also-like products from same category on single product page'
    },
    categories: {
        type: DataTypes.JSON,
        defaultValue: [],
        comment: 'Array of category name strings managed by the store owner'
    },
    categoryImages: {
        type: DataTypes.JSON,
        defaultValue: {},
        comment: 'Map of category names to image URLs'
    },
    hiddenCategories: {
        type: DataTypes.JSON,
        defaultValue: [],
        comment: 'Array of category names hidden from the landing page category list'
    },
    categoryDetails: {
        type: DataTypes.JSON,
        defaultValue: {},
        comment: 'Map of category names to detail objects { description, metaTitle, metaDesc }'
    },
    subcategories: {
        type: DataTypes.JSON,
        defaultValue: {},
        comment: 'Map of parent category name => array of subcategory objects { name, image, description, metaTitle, metaDesc }'
    },
    categoryAutoplay: {
        type: DataTypes.BOOLEAN,
        defaultValue: false,
        comment: 'Auto-scroll categories on mobile'
    },
    megaMenu: {
        type: DataTypes.JSON,
        defaultValue: [],
        comment: 'Configuration for the frontend navigation Mega Menu'
    },
    mobileBottomMenu: {
        type: DataTypes.JSON,
        defaultValue: [
            { id: 'home', enabled: true },
            { id: 'search', enabled: true },
            { id: 'cart', enabled: true },
            { id: 'whatsapp', enabled: true },
            { id: 'categories', enabled: false },
            { id: 'policies', enabled: false },
            { id: 'profile', enabled: false }
        ],
        comment: 'Configuration for the mobile bottom navigation bar'
    },
    customPages: {
        type: DataTypes.JSON,
        defaultValue: [],
        comment: 'Array of custom pages: { id, title, slug, content }'
    },
    termsConditions: {
        type: DataTypes.TEXT
    },
    privacyPolicy: {
        type: DataTypes.TEXT
    },
    returnPolicy: {
        type: DataTypes.TEXT
    },
    shippingPolicy: {
        type: DataTypes.TEXT
    },
    aboutUs: {
        type: DataTypes.TEXT
    },
    customDomain: {
        type: DataTypes.STRING,
        unique: true,
        allowNull: true,
        comment: 'Optional custom domain mapping (e.g. shop.mystore.com)'
    },
    domainStatus: {
        type: DataTypes.ENUM('pending', 'verified', 'failed'),
        defaultValue: null,
        allowNull: true,
        comment: 'DNS verification status: pending (saved, not verified), verified (DNS confirmed), failed (DNS check failed)'
    },
    domainVerifiedAt: {
        type: DataTypes.DATE,
        allowNull: true,
        comment: 'Timestamp of last successful DNS verification'
    },
    seoConfig: {
        type: DataTypes.JSON,
        defaultValue: {},
        comment: 'Stores meta title, description, keywords, GA/Pixel IDs'
    },
    checkoutMode: {
        type: DataTypes.ENUM('whatsapp', 'gateway'),
        defaultValue: 'whatsapp',
        comment: 'Determines if checkout redirects to WhatsApp or uses Direct Payment Gateway'
    },
    paymentProvider: {
        type: DataTypes.STRING,
        allowNull: true,
        comment: 'e.g. razorpay, phonepe'
    },
    paymentConfig: {
        type: DataTypes.JSON,
        defaultValue: {},
        comment: 'Stores API keys/secrets securely',
        // #29: per-store gateway secrets are encrypted at rest when TOKEN_ENCRYPTION_KEY is set (secretBox.js).
        // (Masking on read for the owner UI is handled separately in routes/wastore.js, #67.)
        ...encryptedJsonAttribute('paymentConfig', ['razorpayKeySecret', 'phonepeSaltKey']),
    },
    checkoutConfig: {
        type: DataTypes.JSON,
        defaultValue: { minOrderValue: 0, flatShippingRate: 0, freeShippingThreshold: 0 },
        comment: 'Stores checkout configuration like min order value, shipping rates'
    },
    taxConfig: {
        type: DataTypes.JSON,
        defaultValue: { enabled: false, type: 'gst', taxInclusive: false, slabs: [], rate: 0, autoGenerateBill: false, autoSendWhatsApp: false },
        comment: 'Stores global tax / GST configuration including tax inclusive flag and multiple slabs'
    },
    shippingConfig: {
        type: DataTypes.JSON,
        defaultValue: { enabled: false, provider: null },
        comment: 'Stores Shiprocket / Delhivery config'
    },
    inventoryConfig: {
        type: DataTypes.JSON,
        defaultValue: {
            autoOutOfStock: false,
            showLowStock: false,
            preventCartAdd: false
        },
        comment: 'Store-level inventory management preferences'
    },
    invoiceConfig: {
        type: DataTypes.JSON,
        defaultValue: {
            prefixOnline: 'ORD-',
            prefixPos: 'POS-',
            prefixAbandoned: 'ABN-',
            onlineStartingNumber: 1001,
            posStartingNumber: 1001
        },
        comment: 'Store-level invoice numbering preferences'
    },
    quotationConfig: {
        type: DataTypes.JSON,
        defaultValue: {},
        comment: 'Quotation settings: { title, prefix, validityDays, terms, logo, businessName, address, state, phone, email, gstin, roundOff, showHsn, showAmountInWords, pricesIncludeTax }. Empty fields fall back to the store details (routes/wastoreQuotations.js).'
    },
    notificationTemplates: {
        type: DataTypes.JSON,
        defaultValue: {},
        comment: 'Per-trigger notification config: { order_placed: { enabled, mode, templateId, customMessage }, ... }'
    },
    isActive: {
        type: DataTypes.BOOLEAN,
        defaultValue: true
    },
    views: {
        type: DataTypes.INTEGER,
        defaultValue: 0
    },
    categoryIdsSyncedAt: {
        type: DataTypes.DATE,
        allowNull: true,
        comment: 'Set once commands/migrateCategoryIds.js has converted this store; saves then keep WaCategory rows in step',
    },
    customerAuthConfig: {
        type: DataTypes.JSON,
        defaultValue: {
            enabled: false,
            methods: ['email_password'], // 'email_password' | 'whatsapp_otp' | both
            allowGuestCheckout: true,
            requireLoginForCheckout: false,
            whatsappRequirement: 'optional' // 'optional' | 'mandatory'
        },
        comment: 'Per-store customer account settings: enable/disable, auth methods, etc.'
    },
    topBarConfig: {
        type: DataTypes.JSON,
        defaultValue: {
            enabled: false,
            messages: [{ id: '1', text: '🚀 Free shipping on orders above ₹999!' }],
            bgColor: '#1e1b4b',
            textColor: '#ffffff',
            marquee: false,
            fontSize: 'sm',
            padding: 'sm',
        },
        comment: 'Announcement bar config: enabled, messages, colors, marquee, sizing'
    },
    paginationConfig: {
        type: DataTypes.JSON,
        defaultValue: { mode: 'none' },
        comment: 'Store product listing pagination mode: none, pagination, load_more'
    },
    categoryDisplayConfig: {
        type: DataTypes.JSON,
        defaultValue: { mobileLayout: 3, shape: 'round' },
        comment: 'Settings for category display: mobileLayout (2, 3, 4), shape (round, circle)'
    },
    abandonedCartConfig: {
        type: DataTypes.JSON,
        defaultValue: {
            enabled: false,
            delayHours: 2,
            templateName: null,
            useTemplate: false,
        },
        comment: 'Abandoned cart recovery settings: enabled, delayHours, WhatsApp template'
    },
    lastViewedOrdersAt: {
        type: DataTypes.DATE,
        allowNull: true,
        comment: 'Timestamp when store owner last viewed the Orders page'
    },
    lastViewedCustomersAt: {
        type: DataTypes.DATE,
        allowNull: true,
        comment: 'Timestamp when store owner last viewed the Customers page'
    },
    lastViewedAbandonedCartsAt: {
        type: DataTypes.DATE,
        allowNull: true,
        comment: 'Timestamp when store owner last viewed the Abandoned Carts page'
    }
}, {
    timestamps: true,
    hooks: {
        beforeCreate: (store) => {
            if (!store.shortId) {
                const crypto = require('crypto');
                store.shortId = crypto.randomBytes(4).toString('hex');
            }
        }
    }
});

module.exports = WaStore;
