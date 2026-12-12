'use strict';

// ─────────────────────────────────────────────────────────────────────────────
// Public storefront projection  (audit #1 / #2)
//
// A WaStore row carries owner-only and secret data: paymentConfig (Razorpay/PhonePe
// secret keys), the seller's PAN/GSTIN/legal-name/address inside taxConfig, internal
// notificationTemplates / abandonedCartConfig, and the raw customerAuthConfig. None of it
// may reach a public store page.
//
// The public API routes (routes/wastore.js /public/:slug and /public/domain/:domain) already
// strip these, but they did it with duplicated inline code, and the server-side rendered
// store pages in index.js embedded `store.toJSON()` RAW into window.__STORE_INITIAL_DATA__ —
// leaking everything. This module is the single source of truth so the API and the SSR can
// never drift again.
//
// NOTE: category-id → name/image projection (projectStoreCategories/projectProductCategories)
// is a SEPARATE, async concern handled by the API routes; it is not a data-leak, so it is left
// to the callers. This helper only removes secret/PII fields and is synchronous.
// ─────────────────────────────────────────────────────────────────────────────

const { publicCustomerAuthConfig } = require('./customerAuthConfig');

// Whole columns that must never appear on a public store page.
const SECRET_STORE_FIELDS = ['User', 'paymentConfig', 'notificationTemplates', 'abandonedCartConfig'];
// Confidential seller fields inside taxConfig (kept server-side; the rest of taxConfig is
// needed by the checkout modal to compute/show tax).
const TAX_PII_FIELDS = ['sellerPan', 'sellerGstin', 'sellerLegalName', 'sellerAddress', 'sellerState', 'sellerStateCode'];
// Owner-only product fields.
const SECRET_PRODUCT_FIELDS = ['wholesalePrice', 'costPrice'];

const toPlain = (row) => (row && typeof row.toJSON === 'function') ? row.toJSON() : (row ? { ...row } : row);

/**
 * Return a public-safe plain copy of a store: secret columns removed, taxConfig PII stripped,
 * customerAuthConfig reduced to its public shape. Never mutates the input.
 */
function projectPublicStore(store) {
    const json = toPlain(store);
    if (!json || typeof json !== 'object') return json;

    for (const f of SECRET_STORE_FIELDS) delete json[f];

    if (json.taxConfig && typeof json.taxConfig === 'object') {
        const safeTax = { ...json.taxConfig };
        for (const f of TAX_PII_FIELDS) delete safeTax[f];
        json.taxConfig = safeTax;
    }

    // publicCustomerAuthConfig tolerates undefined/null and returns the public subset.
    json.customerAuthConfig = publicCustomerAuthConfig(json.customerAuthConfig);

    return json;
}

/** Return a public-safe plain copy of a product: owner-only price fields removed. */
function projectPublicProduct(product) {
    const obj = toPlain(product);
    if (!obj || typeof obj !== 'object') return obj;
    for (const f of SECRET_PRODUCT_FIELDS) delete obj[f];
    return obj;
}

/**
 * Escape a string for safe interpolation into HTML text or a double-quoted attribute.
 * Used by the SSR store renderers for merchant-controlled values (store name, description,
 * image URLs) so a tenant cannot inject script into their public store page (#2).
 */
function escapeHtml(str) {
    return String(str == null ? '' : str)
        .replace(/&/g, '&amp;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
}

module.exports = {
    projectPublicStore,
    projectPublicProduct,
    escapeHtml,
    SECRET_STORE_FIELDS,
    TAX_PII_FIELDS,
    SECRET_PRODUCT_FIELDS,
};
