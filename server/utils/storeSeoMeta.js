// Search-engine tags for public store pages, worked out on the server.
//
// The storefront is a static React app, so crawlers that don't run JavaScript (and Google's first
// pass) only see what the Cloudflare Worker puts in the HTML. The Worker asks
// GET /api/wastore/public-seo for each store URL and applies the answer:
//   status 404  → the page is served with HTTP 404 (unknown product, category or page)
//   redirect    → HTTP 301 (old product URL → current one, platform URL → verified custom domain)
//   otherwise   → title, description, canonical, robots, Open Graph and JSON-LD for that exact page
//
// The sitemap uses the same helpers so the URLs it lists are the URLs these pages call canonical.

const { Op } = require('sequelize');
const { sequelize } = require('../config/database');
const WaProduct = require('../models/WaProduct');
const User = require('../models/User');
const Plan = require('../models/Plan');
const { loadCategoryIndex } = require('../services/storeCategories');

const PLATFORM_ORIGIN = (process.env.FRONTEND_URL && !process.env.FRONTEND_URL.includes('localhost')
    ? process.env.FRONTEND_URL
    : 'https://onedash.cloud').replace(/\/+$/, '');

// Must match slugifyProduct() in the client (client/src/utils/productSlug.js)
function slugifyProduct(product) {
    if (product.slug) return product.slug;
    const nameSlug = (product.name || '')
        .toLowerCase()
        .trim()
        .replace(/[^\w\s-]/g, '')
        .replace(/[\s_]+/g, '-')
        .replace(/-+/g, '-')
        .slice(0, 60);
    const shortId = product.id ? String(product.id).replace(/-/g, '').slice(0, 8) : '';
    return shortId ? `${nameSlug}--${shortId}` : nameSlug;
}

const parseJson = (v, fallback) => {
    if (v == null) return fallback;
    if (typeof v !== 'string') return v;
    try { return JSON.parse(v); } catch { return fallback; }
};

const hasVerifiedDomain = (store) => !!(store.customDomain && store.domainStatus === 'verified');

// The store's own host as saved (e.g. "www.mystore.in"), lower-case, without scheme or slash
const storeDomainHost = (store) => String(store.customDomain || '').trim().toLowerCase()
    .replace(/^https?:\/\//, '').replace(/\/.*$/, '');

// Where the store's pages live: its verified custom domain, otherwise onedash.cloud/store/<slug>
function storeBaseUrl(store) {
    return hasVerifiedDomain(store)
        ? `https://${storeDomainHost(store)}`
        : `${PLATFORM_ORIGIN}/store/${store.slug}`;
}

const productUrl = (store, product) => `${storeBaseUrl(store)}/product/${slugifyProduct(product)}`;
// The category page: /category/<slug> for stores converted to category ids, /category/<name> otherwise
const categoryUrl = (store, slugOrName) => `${storeBaseUrl(store)}/category/${encodeURIComponent(slugOrName)}`;

function absoluteImage(url) {
    if (!url || typeof url !== 'string') return '';
    if (/^https?:\/\//i.test(url)) return url;
    const api = (process.env.VITE_API_URL || process.env.APP_URL || '').replace(/\/+$/, '');
    return api ? `${api}${url.startsWith('/') ? '' : '/'}${url}` : '';
}

// A store may appear in search when it is live (owner on an active plan that includes the store)
// and the owner has not switched on "Hide store from search engines".
async function isStoreSearchable(store) {
    if (!store || !store.isActive) return false;
    if (parseJson(store.seoConfig, {})?.noindex === true) return false;
    const owner = await User.findByPk(store.userId, { attributes: ['plan', 'planStatus'] });
    if (!owner || (owner.planStatus !== 'Active' && owner.planStatus !== 'Trial')) return false;
    const { resolvePlanForUser } = require('../services/accountPlan');
    const plan = await resolvePlanForUser(owner);
    return !!plan?.allowWaStore;
}

// Product named by a URL segment: "<name>--<first 8 hex of id>", a custom slug, or the full UUID
async function findProductByUrlKey(storeId, key) {
    const k = String(key || '').toLowerCase();
    const or = [{ slug: key }];
    if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(k)) or.push({ id: k });
    const shortId = k.includes('--') ? k.split('--').pop() : '';
    if (/^[0-9a-f]{8}$/.test(shortId)) {
        or.push(sequelize.where(sequelize.cast(sequelize.col('id'), 'TEXT'), { [Op.like]: `${shortId}-%` }));
    }
    return WaProduct.findOne({ where: { storeId, [Op.or]: or } });
}

function storeCategories(store) {
    const list = parseJson(store.categories, []);
    return Array.isArray(list) ? list.filter(Boolean) : [];
}

function organizationFor(store, base) {
    return {
        '@type': 'Organization',
        name: store.name,
        url: base,
        ...(absoluteImage(store.logo) ? { logo: absoluteImage(store.logo) } : {}),
    };
}

// ── Quality bar for stores on onedash.cloud ─────────────────────────────────
// A store without its own domain lives on onedash.cloud, so Google judges it as part of the
// platform's site. It is listed in the sitemap and allowed in search only when it looks like a
// real shop: meta title, meta description and logo set, and at least MIN_COMPLETE_PRODUCTS
// in-stock products that each have an image and a description. Other stores still work for
// customers; their pages just say noindex. Stores on a verified custom domain are their owner's
// site and are not held to this bar.
const MIN_COMPLETE_PRODUCTS = 10;
const MIN_DESCRIPTION_CHARS = 30;
const QUALITY_TTL_MS = 10 * 60 * 1000;
const _qualityCache = new Map(); // store id → { result, expiresAt }

const plainText = (html) => String(html || '').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/gi, ' ').replace(/\s+/g, ' ').trim();
const hasImage = (product) => (parseJson(product.imageUrls, []) || []).some(u => typeof u === 'string' && u.trim());

/** An in-stock product with at least one image and a real description. */
function isCompleteProduct(product) {
    return !!product.inStock && hasImage(product) && plainText(product.description).length >= MIN_DESCRIPTION_CHARS;
}

/**
 * Whether a store meets the quality bar, item by item.
 * @param {object} store
 * @param {{ fresh?: boolean }} [opts]  fresh: skip the 10-minute cache (and refresh it), so an owner
 *                                      who just fixed something sees it, and search follows at once
 * @returns {Promise<{ ok: boolean, completeProducts: number, checks: {key: string, ok: boolean}[], missing: string[] }>}
 */
async function storeQuality(store, { fresh = false } = {}) {
    const cached = _qualityCache.get(store.id);
    if (!fresh && cached && cached.expiresAt > Date.now()) return cached.result;

    const seo = parseJson(store.seoConfig, {}) || {};
    const candidates = await WaProduct.findAll({
        where: { storeId: store.id, inStock: true, description: { [Op.ne]: null } },
        attributes: ['id', 'description', 'imageUrls', 'inStock'],
        order: [['updatedAt', 'DESC']],
        limit: 500,
    });
    const completeProducts = candidates.filter(isCompleteProduct).length;

    const checks = [
        { key: 'metaTitle', label: 'meta title', ok: !!String(seo.metaTitle || '').trim() },
        { key: 'metaDescription', label: 'meta description', ok: !!String(seo.metaDescription || '').trim() },
        { key: 'logo', label: 'logo', ok: !!String(store.logo || '').trim() },
        {
            key: 'products',
            label: `${MIN_COMPLETE_PRODUCTS} in-stock products with an image and description (has ${completeProducts})`,
            ok: completeProducts >= MIN_COMPLETE_PRODUCTS,
        },
    ];
    const missing = checks.filter(c => !c.ok).map(c => c.label);
    const result = { ok: missing.length === 0, completeProducts, checks: checks.map(({ key, ok }) => ({ key, ok })), missing };
    _qualityCache.set(store.id, { result, expiresAt: Date.now() + QUALITY_TTL_MS });
    return result;
}

/**
 * Everything the store owner needs to see about whether Google may list the store.
 * status: 'listed' | 'needs-work' | 'hidden' (owner ticked "Hide") | 'inactive' (store switched off)
 *       | 'plan' (owner's plan doesn't include the store, or has expired)
 */
async function storeSearchReadiness(store) {
    const seo = parseJson(store.seoConfig, {}) || {};
    const quality = await storeQuality(store, { fresh: true });
    const customDomain = hasVerifiedDomain(store);
    let status;
    if (!store.isActive) status = 'inactive';
    else if (seo.noindex === true) status = 'hidden';
    else if (!(await isStoreSearchable(store))) status = 'plan';
    else status = (customDomain || quality.ok) ? 'listed' : 'needs-work';
    return {
        status,
        customDomain,
        minProducts: MIN_COMPLETE_PRODUCTS,
        minDescriptionChars: MIN_DESCRIPTION_CHARS,
        completeProducts: quality.completeProducts,
        checks: quality.checks,
    };
}

/**
 * Whether a store's pages may be in search: it must be searchable (active, on a plan with the
 * store, not hidden by its owner), and, when it lives on onedash.cloud, meet the quality bar.
 */
async function isStoreIndexable(store) {
    if (!(await isStoreSearchable(store))) return false;
    if (hasVerifiedDomain(store)) return true;
    return (await storeQuality(store)).ok;
}

/**
 * Work out the head tags for one store page.
 * @param {object} store  WaStore instance
 * @param {string} path   path inside the store: "/", "/product/x", "/category/y", "/pages/z", ...
 * @param {boolean} viaPlatform  true when the request came in on onedash.cloud/store/<slug>
 */
async function buildStorePageSeo(store, path, { viaPlatform = false, requestHost = '' } = {}) {
    const base = storeBaseUrl(store);
    const clean = ('/' + String(path || '/').replace(/^\/+/, '')).replace(/\/+$/, '') || '/';

    // A store with a verified custom domain lives there; the platform copy redirects
    if (viaPlatform && hasVerifiedDomain(store)) {
        return { redirect: `${base}${clean === '/' ? '/' : clean}` };
    }
    // …and on one host only: mystore.in and www.mystore.in both reach the store, so the one that
    // isn't saved as its domain redirects to the one that is (one address per page for Google)
    if (!viaPlatform && requestHost && hasVerifiedDomain(store)
        && String(requestHost).toLowerCase() !== storeDomainHost(store)) {
        return { redirect: `${base}${clean === '/' ? '/' : clean}` };
    }

    const seo = parseJson(store.seoConfig, {}) || {};
    const searchable = await isStoreIndexable(store);
    const robotsIndex = searchable ? 'index, follow' : 'noindex, follow';
    const storeImage = absoluteImage(seo.ogImage) || absoluteImage(store.logo) || absoluteImage(store.coverImage);
    const page = {
        status: 200,
        siteName: store.name,
        robots: robotsIndex,
        image: storeImage,
        ogType: 'website',
        jsonLd: [],
    };
    const segs = clean.split('/').filter(Boolean).map(s => { try { return decodeURIComponent(s); } catch { return s; } });

    // ── Store home ────────────────────────────────────────────────────────────
    if (segs.length === 0) {
        page.title = seo.metaTitle || `${store.name} | Online Store`;
        page.description = seo.metaDescription || store.description || `Shop online at ${store.name}.`;
        page.canonical = base;
        page.jsonLd.push({
            '@context': 'https://schema.org',
            '@type': 'OnlineStore',
            name: store.name,
            url: base,
            ...(store.description ? { description: store.description } : {}),
            ...(storeImage ? { image: storeImage } : {}),
            ...(absoluteImage(store.logo) ? { logo: absoluteImage(store.logo) } : {}),
            ...(store.currency ? { currenciesAccepted: store.currency } : {}),
            ...(store.whatsappNumber ? { telephone: String(store.whatsappNumber) } : {}),
        });
        return page;
    }

    const [first, second] = segs;

    // ── Product ───────────────────────────────────────────────────────────────
    if (first === 'product' && second && segs.length === 2) {
        const product = await findProductByUrlKey(store.id, second);
        if (!product) return { status: 404, robots: 'noindex, follow', title: `Product not found | ${store.name}` };
        const expected = slugifyProduct(product);
        if (second !== expected) return { redirect: productUrl(store, product) };

        const url = productUrl(store, product);
        const images = (parseJson(product.imageUrls, []) || []).map(absoluteImage).filter(Boolean);
        const price = parseFloat(product.price || 0).toFixed(2);
        page.title = product.metaTitle || `${product.name} | ${store.name}`;
        page.description = product.metaDescription || product.description || `Buy ${product.name} online from ${store.name}.`;
        page.canonical = url;
        page.image = absoluteImage(product.ogImage) || images[0] || storeImage;
        page.ogType = 'product';
        // On onedash.cloud, a product without an image or description stays out of search
        if (!hasVerifiedDomain(store) && !isCompleteProduct(product)) page.robots = 'noindex, follow';
        page.productMeta = { price, currency: store.currency || 'INR', availability: product.inStock ? 'in stock' : 'out of stock' };

        // Converted stores: the category's current name comes from the product's category id
        const categoryIndex = await loadCategoryIndex(store);
        const categoryRow = categoryIndex && categoryIndex.categoryOf(product);
        const categoryName = categoryRow?.name || product.category;
        const crumbs = [{ '@type': 'ListItem', position: 1, name: store.name, item: base }];
        if (categoryName) crumbs.push({ '@type': 'ListItem', position: 2, name: categoryName, item: categoryUrl(store, categoryRow?.slug || categoryName) });
        crumbs.push({ '@type': 'ListItem', position: crumbs.length + 1, name: product.name, item: url });

        page.jsonLd.push({
            '@context': 'https://schema.org',
            '@type': 'Product',
            name: product.name,
            ...(product.description ? { description: product.description } : {}),
            ...(images.length ? { image: images } : {}),
            url,
            ...(product.sku ? { sku: product.sku } : {}),
            ...(categoryName ? { category: categoryName } : {}),
            offers: {
                '@type': 'Offer',
                url,
                price,
                priceCurrency: store.currency || 'INR',
                availability: product.inStock ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
                itemCondition: 'https://schema.org/NewCondition',
                seller: organizationFor(store, base),
            },
        });
        page.jsonLd.push({ '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: crumbs });
        return page;
    }

    // ── Category ──────────────────────────────────────────────────────────────
    if (first === 'category' && second && segs.length === 2) {
        // Converted stores: the page lives at /category/<slug>, which a rename doesn't change.
        // A name (any spelling) or an earlier name finds the category and redirects to its slug.
        const categoryIndex = await loadCategoryIndex(store);
        let name = second;
        let urlPart = second;
        let details;
        if (categoryIndex) {
            const row = categoryIndex.find(second);
            if (!row) return { status: 404, robots: 'noindex, follow', title: `Category not found | ${store.name}` };
            if (second !== row.slug) return { redirect: categoryUrl(store, row.slug) };
            name = row.name;
            urlPart = row.slug;
            details = { description: row.description, metaTitle: row.metaTitle, metaDesc: row.metaDesc };
        } else {
            const exists = storeCategories(store).includes(second)
                || !!(await WaProduct.findOne({ where: { storeId: store.id, category: second }, attributes: ['id'] }));
            if (!exists) return { status: 404, robots: 'noindex, follow', title: `Category not found | ${store.name}` };
            details = (parseJson(store.categoryDetails, {}) || {})[second] || {};
        }
        const url = categoryUrl(store, urlPart);
        page.title = details.metaTitle || `${name} | ${store.name}`;
        page.description = details.metaDesc || details.description || `Shop ${name} at ${store.name}.`;
        page.canonical = url;
        page.jsonLd.push({ '@context': 'https://schema.org', '@type': 'CollectionPage', name, url, isPartOf: { '@type': 'WebSite', name: store.name, url: base } });
        page.jsonLd.push({
            '@context': 'https://schema.org', '@type': 'BreadcrumbList',
            itemListElement: [
                { '@type': 'ListItem', position: 1, name: store.name, item: base },
                { '@type': 'ListItem', position: 2, name, item: url },
            ],
        });
        return page;
    }

    if (first === 'categories' && segs.length === 1) {
        page.title = `All Categories | ${store.name}`;
        page.description = `Browse every category at ${store.name}.`;
        page.canonical = `${base}/categories`;
        return page;
    }

    // ── Policy / info pages ───────────────────────────────────────────────────
    if (first === 'pages' && second && segs.length === 2) {
        const names = {
            'about-us': 'About Us', 'contact-us': 'Contact Us', 'privacy-policy': 'Privacy Policy',
            'terms-and-conditions': 'Terms & Conditions', 'return-policy': 'Return Policy', 'shipping-policy': 'Shipping Policy',
        };
        const custom = (parseJson(store.customPages, []) || []).find(p => p && p.slug === second);
        const title = names[second] || custom?.title;
        if (!title) return { status: 404, robots: 'noindex, follow', title: `Page not found | ${store.name}` };
        page.title = `${title} | ${store.name}`;
        page.description = `${title} for ${store.name}.`;
        page.canonical = `${base}/pages/${second}`;
        return page;
    }

    // ── Private pages: show them, but keep them out of search ────────────────
    if (['account', 'verify', 'order-success'].includes(first)) {
        return { ...page, robots: 'noindex, nofollow', title: store.name, description: '', canonical: '', jsonLd: [] };
    }

    return { status: 404, robots: 'noindex, follow', title: `Page not found | ${store.name}` };
}

module.exports = {
    PLATFORM_ORIGIN,
    slugifyProduct,
    storeBaseUrl,
    productUrl,
    categoryUrl,
    isStoreSearchable,
    isStoreIndexable,
    storeDomainHost,
    isCompleteProduct,
    storeQuality,
    storeSearchReadiness,
    MIN_COMPLETE_PRODUCTS,
    buildStorePageSeo,
    storeCategories,
    absoluteImage,
};
