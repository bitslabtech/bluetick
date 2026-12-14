'use strict';
/**
 * Smaller public storefront endpoints (database plan, Phase 4.4a, section 7.3).
 *
 * Every storefront page used to load the whole store and every product (GET /public/:slug) and
 * then search, filter, sort and page in the browser. These endpoints do that on the server from
 * the same cached data (services/storefrontCache.js), with the same rules the pages use today,
 * so a page gets only what it shows. GET /public/:slug stays as it is for one more release.
 *
 *   GET /api/wastore/public/:slug/header                 store without page texts, category list and counts
 *   GET /api/wastore/public/domain/:domain/header        the same, found by custom domain
 *   GET /api/wastore/public/:slug/products?page&limit&category&sub&sort&all
 *   GET /api/wastore/public/:slug/product/:key            one product + up to 8 suggestions
 *   GET /api/wastore/public/:slug/home                    trending, collection sections, video products
 *   GET /api/wastore/public/:slug/search?q&limit          up to 20 results
 *   GET /api/wastore/public/:slug/page/:key               one policy or custom page
 *
 * All are read-only. Replies may be cached by the browser but must be re-checked
 * (no-cache + ETag), so a store edit shows on the next visit.
 */
const express = require('express');
const { getStorefront, StorefrontError } = require('../services/storefrontCache');

const router = express.Router();

const PAGE_FIELDS = { 'terms-and-conditions': 'termsConditions', 'privacy-policy': 'privacyPolicy', 'return-policy': 'returnPolicy', 'shipping-policy': 'shippingPolicy', 'about-us': 'aboutUs' };
const PAGE_TITLES = { 'terms-and-conditions': 'Terms & Conditions', 'privacy-policy': 'Privacy Policy', 'return-policy': 'Return & Refund Policy', 'shipping-policy': 'Shipping Policy', 'about-us': 'About Us' };
const TEXT_FIELDS = Object.values(PAGE_FIELDS);
const MAX_LIMIT = 48;

// Same rule as the store footer: text left after removing tags
const hasContent = (html) => typeof html === 'string' && html.replace(/<[^>]*>?/gm, '').trim().length > 0;

// The store's category names: the store's own list first, then any other product category (as the pages do)
const categoryNames = (sf) => {
    const admin = Array.isArray(sf.store.categories) ? sf.store.categories : [];
    return [...new Set([...admin, ...sf.products.map((p) => p.category).filter(Boolean)])];
};

const inSub = (p, sub) => {
    if (!p.subCategories) return false;
    if (Array.isArray(p.subCategories)) return p.subCategories.includes(sub);
    if (typeof p.subCategories === 'string') {
        try { const arr = JSON.parse(p.subCategories); return Array.isArray(arr) && arr.includes(sub); } catch { return p.subCategories.split(',').map((s) => s.trim()).includes(sub); }
    }
    return false;
};

// Sorts the pages offer; anything else is newest first
const price = (p) => parseFloat(p.price) || 0;
const SORTS = {
    'price-asc': (a, b) => price(a) - price(b),
    price_asc: (a, b) => price(a) - price(b),
    'price-desc': (a, b) => price(b) - price(a),
    price_desc: (a, b) => price(b) - price(a),
    oldest: (a, b) => new Date(a.createdAt) - new Date(b.createdAt),
    name_asc: (a, b) => (a.name || '').localeCompare(b.name || ''),
};
const newest = (a, b) => new Date(b.createdAt) - new Date(a.createdAt);

// The short id in a product address ("blue-shirt--a1b2c3d4"), as the product page reads it
const shortIdOf = (key) => { const parts = String(key).split('--'); return parts.length > 1 ? parts[parts.length - 1] : String(key); };

const send = (res, body) => {
    res.setHeader('Cache-Control', 'no-cache');
    res.json(body);
};

// Wrap a handler: load the storefront, map 404/403 like GET /public/:slug
const withStore = (fn) => async (req, res) => {
    try {
        const sf = await getStorefront(req.params.domain ? { domain: req.params.domain } : { slug: req.params.slug });
        await fn(req, res, sf);
    } catch (err) {
        if (err instanceof StorefrontError) return res.status(err.status).json({ error: err.message });
        console.error('[STOREFRONT]', req.path, err.message);
        res.status(500).json({ error: 'Server error fetching store' });
    }
};

// Store fields without the long page texts; which pages have text is in hasPage
const header = withStore(async (req, res, sf) => {
    const store = { ...sf.store };
    const hasPage = {};
    for (const f of TEXT_FIELDS) { hasPage[f] = hasContent(store[f]); delete store[f]; }
    store.customPages = Array.isArray(sf.store.customPages)
        ? sf.store.customPages.map((p) => ({ slug: p.slug, title: p.title }))
        : sf.store.customPages;
    // Per category: how many products, and the first product picture (the categories page
    // shows it when the category has no image of its own)
    const categoryCounts = {};
    const categoryCovers = {};
    for (const p of sf.products) {
        if (!p.category) continue;
        categoryCounts[p.category] = (categoryCounts[p.category] || 0) + 1;
        if (!categoryCovers[p.category] && Array.isArray(p.imageUrls) && p.imageUrls.length > 0) categoryCovers[p.category] = p.imageUrls[0];
    }
    send(res, { store, hasPage, categories: categoryNames(sf), categoryCounts, categoryCovers, totalProducts: sf.products.length });
});
router.get('/:slug/header', header);
// A custom domain's store (www. or not), as GET /public/domain/:domain finds it
router.get('/domain/:domain/header', header);

// Sub-category counts within one category, as the category page counts them
const subCounts = (list) => {
    const counts = {};
    for (const p of list) {
        let subs = [];
        if (Array.isArray(p.subCategories)) subs = p.subCategories;
        else if (typeof p.subCategories === 'string') {
            try { subs = JSON.parse(p.subCategories); } catch { subs = p.subCategories.split(',').map((x) => x.trim()); }
        }
        if (Array.isArray(subs)) for (const x of subs) counts[x] = (counts[x] || 0) + 1;
    }
    return counts;
};

// all=1: every match on one page (the store's "show all" grid setting and the category page,
// which list everything as before). With a category, subCounts and categoryTotal cover the whole
// category, before any sub-category filter.
router.get('/:slug/products', withStore(async (req, res, sf) => {
    const { category, sub, sort } = req.query;
    let list = sf.products;
    let counts;
    let categoryTotal;
    if (category) { list = list.filter((p) => p.category === category); counts = subCounts(list); categoryTotal = list.length; }
    if (sub) list = list.filter((p) => inSub(p, sub));
    list = [...list].sort(SORTS[sort] || newest);
    const all = req.query.all === '1';
    const limit = all ? Math.max(1, list.length) : Math.min(MAX_LIMIT, Math.max(1, parseInt(req.query.limit) || 24));
    const page = all ? 1 : Math.max(1, parseInt(req.query.page) || 1);
    const body = { products: list.slice((page - 1) * limit, page * limit), total: list.length, page, limit };
    if (counts) { body.subCounts = counts; body.categoryTotal = categoryTotal; }
    send(res, body);
}));

// Found by its own slug, by the short id at the end of the address, or by its full id
router.get('/:slug/product/:key', withStore(async (req, res, sf) => {
    const key = req.params.key;
    const shortId = shortIdOf(key);
    const product = sf.products.find((p) => (p.slug && p.slug === key) || String(p.id).replace(/-/g, '').slice(0, 8) === shortId || p.id === key);
    if (!product) return res.status(404).json({ error: 'Product not found' });
    const suggestions = sf.store.showCrossSells === false || !product.category
        ? []
        : sf.products.filter((p) => p.category === product.category && p.id !== product.id).slice(0, 8);
    send(res, { product, suggestions });
}));

// Trending and the collection rows chosen in the store settings (8 products each, plus the total)
router.get('/:slug/home', withStore(async (req, res, sf) => {
    const names = Array.isArray(sf.store.homepageCollections) ? sf.store.homepageCollections : [];
    const collections = names.map((name) => {
        const all = sf.products.filter((p) => p.category === name);
        return { name, products: all.slice(0, 8), total: all.length };
    }).filter((c) => c.total > 0);
    // Products the store's shoppable videos link to, by id
    const videoIds = new Set((Array.isArray(sf.store.shoppableVideos) ? sf.store.shoppableVideos : []).map((v) => v && v.productId).filter(Boolean));
    const videoProducts = {};
    if (videoIds.size) for (const p of sf.products) if (videoIds.has(p.id)) videoProducts[p.id] = p;
    send(res, { trendingProducts: sf.trendingProducts, collections, videoProducts });
}));

// Name or description contains the words typed (any case), as the header search does
router.get('/:slug/search', withStore(async (req, res, sf) => {
    const q = String(req.query.q || '').toLowerCase().slice(0, 100);
    if (!q.trim()) return send(res, { products: [], total: 0 });
    const hits = sf.products.filter((p) => (p.name || '').toLowerCase().includes(q) || (p.description && String(p.description).toLowerCase().includes(q)));
    const limit = Math.min(20, Math.max(1, parseInt(req.query.limit) || 20));
    send(res, { products: hits.slice(0, limit), total: hits.length });
}));

router.get('/:slug/page/:key', withStore(async (req, res, sf) => {
    const key = req.params.key;
    if (PAGE_FIELDS[key]) return send(res, { key, title: PAGE_TITLES[key], content: sf.store[PAGE_FIELDS[key]] || '' });
    const custom = Array.isArray(sf.store.customPages) ? sf.store.customPages.find((p) => p.slug === key) : null;
    if (!custom) return res.status(404).json({ error: 'Page not found' });
    send(res, { key, title: custom.title || 'Page', content: custom.content || '' });
}));

module.exports = router;
