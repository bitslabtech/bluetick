import axios from 'axios';

/**
 * Smaller public storefront requests (database plan, Phase 4.4b).
 *
 * Store pages used to load the whole store and every product (GET /api/wastore/public/:slug),
 * about 1 MB for a 500-product store, just to show a header, one product or one policy page.
 * These read only what the page shows. The server answers from its storefront cache, and the
 * browser may keep a reply but re-checks it each time (no-cache + ETag), so edits show at once.
 */
const base = (slug) => `${import.meta.env.VITE_API_URL}/api/wastore/public/${encodeURIComponent(slug)}`;

/**
 * Store settings without the long page texts. hasPage (which policy pages have text) is put on
 * the store object, so storeHasPage() works on it as it does on a full store.
 * Returns { store, categories, categoryCounts, totalProducts }.
 */
export async function fetchStoreHeader(slug) {
    const { data } = await axios.get(`${base(slug)}/header`);
    return { ...data, store: { ...data.store, hasPage: data.hasPage } };
}

/** One product (by its address: slug, short id or id) and up to 8 from the same category. */
export async function fetchStoreProduct(slug, key) {
    const { data } = await axios.get(`${base(slug)}/product/${encodeURIComponent(key)}`);
    return data;
}

/** Trending products, the chosen collection rows (8 each + total) and the shoppable videos' products by id. */
export async function fetchStoreHome(slug) {
    const { data } = await axios.get(`${base(slug)}/home`);
    return data;
}

/**
 * A page of products: { products, total, page, limit } (+ subCounts when a category is given).
 * params: page, limit (≤ 48), category, sub, sort, all ('1' = every match).
 */
export async function fetchStoreProducts(slug, params) {
    const { data } = await axios.get(`${base(slug)}/products`, { params });
    return data;
}

/** One policy page or custom page: { key, title, content }. 404 when it does not exist. */
export async function fetchStorePage(slug, key) {
    const { data } = await axios.get(`${base(slug)}/page/${encodeURIComponent(key)}`);
    return data;
}

/** Products whose name or description contains the words typed: { products, total }. */
export async function searchStoreProducts(slug, q, limit = 20) {
    const { data } = await axios.get(`${base(slug)}/search`, { params: { q, limit } });
    return data;
}

const hasContent = (html) => !!html && html.replace(/<[^>]*>?/gm, '').trim().length > 0;

/**
 * Whether a policy page (termsConditions, privacyPolicy, returnPolicy, shippingPolicy, aboutUs)
 * has text. Works on a full store (the texts) and on a header store (its hasPage flags).
 */
export function storeHasPage(store, field) {
    if (!store) return false;
    if (store.hasPage && field in store.hasPage) return !!store.hasPage[field];
    return hasContent(store[field]);
}
