const express = require('express');
const router = express.Router();
const { Op } = require('sequelize');
const WaStore = require('../models/WaStore');
const WaProduct = require('../models/WaProduct');
const Blog = require('../models/Blog');
const LandingPage = require('../models/LandingPage');
const auth = require('../middleware/auth');
const admin = require('../middleware/admin');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { loadCategoryIndex } = require('../services/storeCategories');
const { storeBaseUrl, productUrl, categoryUrl, storeCategories, isStoreSearchable, isStoreIndexable, isCompleteProduct, absoluteImage, storeDomainHost } = require('../utils/storeSeoMeta');

// ─── Platform-host detection ──────────────────────────────────────────────────
// Matches the same logic as server/routes/robots.js and server/index.js.
const _platformDomain = (process.env.PLATFORM_DOMAIN || '')
    .toLowerCase().replace(/^https?:\/\//, '').replace(/\/+$/, '');
const _extraPlatformDomains = (process.env.EXTRA_PLATFORM_DOMAINS || '')
    .split(',')
    .map(d => d.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, ''))
    .filter(Boolean);
const PAAS_PATTERNS = [
    'sslip.io', 'nip.io', 'traefik.me',
    'ngrok.io', 'ngrok-free.app',
    'railway.app', 'onrender.com', 'vercel.app', 'netlify.app',
    'workers.dev'
];

function isPlatformHost(hostname) {
    if (!hostname) return true;
    const h = hostname.toLowerCase().split(':')[0];
    if (h === 'localhost' || h === '127.0.0.1') return true;
    if (/^(\d{1,3}\.){3}\d{1,3}$/.test(h)) return true;
    if (PAAS_PATTERNS.some(p => h.includes(p))) return true;
    if (_platformDomain && (h === _platformDomain || h.endsWith(`.${_platformDomain}`))) return true;
    if (_extraPlatformDomains.some(d => h === d || h.endsWith(`.${d}`))) return true;
    if (h === 'onedash.cloud'  || h.endsWith('.onedash.cloud'))  return true;
    if (h === 'bluetick.cloud' || h.endsWith('.bluetick.cloud')) return true;
    return false;
}

// ─── Helper: escape XML special characters ────────────────────────────────────
function escapeXml(str) {
    if (!str) return '';
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&apos;');
}

// ─── Helper: build a URL entry ────────────────────────────────────────────────
// Google ignores <changefreq> and <priority>, and distrusts <lastmod> that is always "now",
// so entries carry only a real last-modified date (or none).
function urlEntry(loc, { lastmod, imageXml = '' } = {}) {
    return `
    <url>
        <loc>${escapeXml(loc)}</loc>${lastmod ? `
        <lastmod>${lastmod}</lastmod>` : ''}${imageXml}
    </url>`;
}

// Google reads only <image:loc>; image:title and image:caption are deprecated
function imageEntry(urls) {
    return [].concat(urls || []).filter(u => /^https?:\/\//i.test(u || '')).map(u => `
        <image:image>
            <image:loc>${escapeXml(u)}</image:loc>
        </image:image>`).join('');
}

// A product's images as absolute URLs (uploads live on the API host, not the store's domain).
// Google reads up to 1,000 per page; 10 is plenty and keeps the file small.
function productImages(product) {
    let images = product.imageUrls || [];
    if (typeof images === 'string') { try { images = JSON.parse(images); } catch (_) { images = []; } }
    return (Array.isArray(images) ? images : []).map(absoluteImage).filter(Boolean).slice(0, 10);
}

// The store pages built from the store's own text (/pages/<slug>), listed only when they have text
const STORE_INFO_PAGES = [
    ['about-us', 'aboutUs'], ['privacy-policy', 'privacyPolicy'], ['terms-and-conditions', 'termsConditions'],
    ['return-policy', 'returnPolicy'], ['shipping-policy', 'shippingPolicy'],
];
const hasText = (html) => String(html || '').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/gi, ' ').trim().length > 0;
const parseList = (v) => {
    if (Array.isArray(v)) return v;
    if (typeof v === 'string') { try { const p = JSON.parse(v); return Array.isArray(p) ? p : []; } catch (_) { return []; } }
    return [];
};
const isoDate = (d) => {
    const t = d ? new Date(d) : null;
    return t && !Number.isNaN(t.getTime()) ? t.toISOString() : undefined;
};
const newest = (...dates) => dates.map(isoDate).filter(Boolean).sort().pop();
const MAX_SITEMAP_URLS = 50000; // the sitemap protocol's limit per file

// A store's pages — the same URLs those pages call canonical. Skipped entirely when the store
// shouldn't be in search.
//   onPlatform (onedash.cloud/store/<slug>): the store must meet the quality bar (isStoreIndexable),
//     and only its in-stock products with an image and a description are listed.
//   own domain: every product is listed, in stock or not, because every product page is
//     indexable there (an out-of-stock page says so in its product data).
// Categories the owner hid from the menu, and categories with nothing listed, are left out.
async function storeEntries(store, { onPlatform = false } = {}) {
    if (!(await (onPlatform ? isStoreIndexable(store) : isStoreSearchable(store)))) return '';
    let products = await WaProduct.findAll({
        where: onPlatform ? { storeId: store.id, inStock: true } : { storeId: store.id },
        attributes: ['id', 'name', 'slug', 'category', 'categoryId', 'description', 'imageUrls', 'inStock', 'updatedAt'],
        order: [['updatedAt', 'DESC']],
        limit: MAX_SITEMAP_URLS - 100,
    });
    if (onPlatform) products = products.filter(isCompleteProduct);
    if (products.length === 0) return ''; // an empty store is a thin page
    const base = storeBaseUrl(store);

    // Store home: changes with the store's settings and with any product
    let xml = urlEntry(base, { lastmod: newest(store.updatedAt, products[0].updatedAt) });

    // Categories: dated by their newest product. Converted stores use the category ids
    // (current name, hidden flag and order from the category rows).
    const categoryIndex = await loadCategoryIndex(store);
    const hidden = new Set(categoryIndex ? categoryIndex.top.filter((r) => r.hidden).map((r) => r.name) : parseList(store.hiddenCategories));
    const categoryDates = new Map();
    for (const p of products) {
        const cat = categoryIndex ? categoryIndex.categoryOf(p)?.name : p.category;
        if (!cat || hidden.has(cat)) continue;
        const d = isoDate(p.updatedAt);
        if (!categoryDates.has(cat) || (d && d > categoryDates.get(cat))) categoryDates.set(cat, d);
    }
    const ordered = [...(categoryIndex ? categoryIndex.top.map((r) => r.name) : storeCategories(store)), ...categoryDates.keys()];
    for (const cat of new Set(ordered)) {
        if (!categoryDates.has(cat)) continue;
        const urlPart = (categoryIndex && categoryIndex.find(cat)?.slug) || cat;
        xml += urlEntry(categoryUrl(store, urlPart), { lastmod: categoryDates.get(cat) });
    }

    // Products, with all their images
    for (const product of products) {
        xml += urlEntry(productUrl(store, product), {
            lastmod: isoDate(product.updatedAt),
            imageXml: imageEntry(productImages(product))
        });
    }

    // About and policy pages with text, and the owner's own pages
    for (const [slug, field] of STORE_INFO_PAGES) {
        if (hasText(store[field])) xml += urlEntry(`${base}/pages/${slug}`, { lastmod: isoDate(store.updatedAt) });
    }
    for (const page of parseList(store.customPages)) {
        if (page && typeof page.slug === 'string' && page.slug.trim() && hasText(page.content)) {
            xml += urlEntry(`${base}/pages/${encodeURIComponent(page.slug.trim())}`, { lastmod: isoDate(store.updatedAt) });
        }
    }
    return xml;
}

// ─── Helper: resolve base URL for platform ────────────────────────────────────
// One canonical form for the platform: https://onedash.cloud — https, no www, no path or slash
function canonicalBase(url) {
    try {
        const u = new URL(/^https?:\/\//i.test(url) ? url : `https://${url}`);
        const host = u.host.toLowerCase().replace(/^www\./, '');
        const local = /^(localhost|127\.0\.0\.1)(:|$)/.test(host);
        return `${local ? u.protocol : 'https:'}//${host}`;
    } catch (_) {
        return String(url).replace(/\/+$/, '');
    }
}

async function resolveBaseUrl(req) {
    return canonicalBase(await resolveRawBaseUrl(req));
}

async function resolveRawBaseUrl(req) {
    if (req?.body?.baseUrl && typeof req.body.baseUrl === 'string') {
        const customUrl = req.body.baseUrl.trim();
        if (customUrl && !customUrl.includes('localhost') && !customUrl.includes('127.0.0.1')) {
            const formatted = customUrl.startsWith('http') ? customUrl : `https://${customUrl}`;
            return formatted.replace(/\/+$/, '');
        }
    }

    try {
        const LandingPage = require('../models/LandingPage');
        const landing = await LandingPage.findOne({ attributes: ['seo'] });
        const canonical = landing?.seo?.canonicalUrl?.trim();
        if (canonical && !canonical.includes('localhost') && !canonical.includes('127.0.0.1')) {
            const formatted = canonical.startsWith('http') ? canonical : `https://${canonical}`;
            return formatted.replace(/\/+$/, '');
        }
    } catch (_) {}

    if (process.env.PLATFORM_DOMAIN && !process.env.PLATFORM_DOMAIN.includes('localhost')) {
        const domain = process.env.PLATFORM_DOMAIN.replace(/^https?:\/\//, '').replace(/\/+$/, '');
        return `https://${domain}`;
    }

    for (const envUrl of [process.env.FRONTEND_URL, process.env.BASE_URL]) {
        if (envUrl && !envUrl.includes('localhost') && !envUrl.includes('127.0.0.1')) {
            return envUrl.replace(/\/+$/, '');
        }
    }

    if (req) {
        const host = (req.headers['x-store-host'] || req.headers['x-forwarded-host'] || req.get('host') || '').toLowerCase();
        if (host && !host.includes('localhost') && !host.includes('127.0.0.1')) {
            const proto = req.headers['x-forwarded-proto'] || req.protocol || 'https';
            return `${proto}://${host}`;
        }
    }

    return process.env.FRONTEND_URL || 'http://localhost:5173';
}

// ─── Builder: Merchant Store Dedicated Sitemap ────────────────────────────────
// Served when Googlebot visits e.g. https://www.amardryfruits.in/sitemap.xml
// Contains ONLY that specific store's pages, categories, and products.
async function buildStoreSitemapXml(requestHost) {
    const lookupHostname = requestHost.startsWith('www.') ? requestHost.slice(4) : requestHost;
    // Only a verified domain is the store's address; before that its pages live on onedash.cloud
    const store = await WaStore.findOne({
        where: { customDomain: [lookupHostname, `www.${lookupHostname}`], domainStatus: 'verified', isActive: true }
    });
    if (!store) return null;

    let xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"\n        xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">`;
    try {
        xml += await storeEntries(store);
    } catch (err) {
        console.error('[Sitemap Store] Error building store entries:', err.message);
    }
    return `${xml}\n</urlset>`;
}

// ─── Static pages: real <lastmod> dates ──────────────────────────────────────
// Each page's text (what /api/seo-render shows crawlers) is fingerprinted. The date moves only when
// that text changes, and is kept in LandingPage.pageDates. A page that still shows only the text
// built into the app has no fingerprint, so it gets no <lastmod> rather than a made-up one.
const STATIC_ROUTES = ['/', '/pricing', '/faq', '/about', '/contact', '/partner', '/privacy', '/terms', '/refund-policy'];

const fingerprint = (text) => crypto.createHash('sha1').update(text).digest('hex');

async function staticPageDates(landing, pages) {
    const { renderBody } = require('./seoRender');
    const settings = landing.toJSON ? landing.toJSON() : landing;
    const saved = (landing.pageDates && typeof landing.pageDates === 'object') ? landing.pageDates : {};
    const next = {};
    const dates = {};
    let changed = false;
    // First sighting of a page with its own text: the settings' last save is the best date we have
    const firstSeen = new Date(landing.updatedAt || Date.now()).toISOString();

    for (const { path: pagePath, text } of pages) {
        let body = text;
        if (body === undefined) {
            try { body = await renderBody(pagePath, settings); } catch (_) { body = ''; }
        }
        if (!body) { if (saved[pagePath]) changed = true; continue; }
        const hash = fingerprint(body);
        const old = saved[pagePath];
        const date = old && old.hash === hash ? old.date : (old ? new Date().toISOString() : firstSeen);
        next[pagePath] = { hash, date };
        dates[pagePath] = date;
        if (!old || old.hash !== hash) changed = true;
    }
    if (changed || Object.keys(saved).some(k => !next[k])) {
        try { await landing.update({ pageDates: next }, { silent: true }); } catch (err) {
            console.error('[Sitemap] Could not save page dates:', err.message);
        }
    }
    return dates;
}

const iso = (d) => {
    const t = d ? new Date(d) : null;
    return t && !Number.isNaN(t.getTime()) ? t.toISOString() : undefined;
};
const latest = (...dates) => dates.map(iso).filter(Boolean).sort().pop();
const pathSlug = (slug) => encodeURIComponent(String(slug).trim());

// ─── Builder: OneDash Platform Sitemap ────────────────────────────────────────
// Served when Googlebot visits https://onedash.cloud/sitemap.xml
// Lists only indexable, canonical pages: published posts, published feature pages, custom pages
// with text, and searchable stores. App screens (/login, /register, /dashboard …) are never listed.
// Excludes any store that has a verified custom domain to prevent duplicate content.
async function buildPlatformSitemapXml(baseUrl) {
    const seen = new Set();
    let xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"\n        xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">`;
    const add = (pathname, opts) => {
        const loc = pathname === '/' ? `${baseUrl}/` : `${baseUrl}${pathname.replace(/\/+$/, '')}`;
        if (seen.has(loc)) return;
        seen.add(loc);
        xml += urlEntry(loc, opts);
    };

    let landing = null;
    try { landing = await LandingPage.getSettings(); } catch (err) {
        console.error('[Sitemap] Error loading landing settings:', err.message);
    }

    // Blog posts (published only), newest change first
    let blogs = [];
    try {
        blogs = await Blog.findAll({
            where: { isPublished: true, slug: { [Op.ne]: null } },
            attributes: ['slug', 'coverImage', 'createdAt', 'updatedAt'],
            order: [['updatedAt', 'DESC']]
        });
    } catch (err) {
        console.error('[Sitemap Platform] Error fetching blog data:', err.message);
    }

    // Custom pages (/p/:slug) with real text only — an empty page is thin
    const customPages = (Array.isArray(landing?.customPages) ? landing.customPages : [])
        .filter(p => p && typeof p.slug === 'string' && p.slug.trim()
            && String(p.content || '').replace(/<[^>]*>/g, ' ').trim());

    // 1. Static pages
    let dates = {};
    if (landing) {
        try {
            dates = await staticPageDates(landing, [
                ...STATIC_ROUTES.map(r => ({ path: r })),
                ...customPages.map(p => ({ path: `/p/${p.slug}`, text: `${p.title || ''}\n${p.content || ''}` })),
            ]);
        } catch (err) {
            console.error('[Sitemap] Error working out page dates:', err.message);
        }
    }
    STATIC_ROUTES.forEach(r => add(r, { lastmod: dates[r] }));

    // /blog changes whenever a post does
    add('/blog', { lastmod: blogs.length ? latest(blogs[0].updatedAt, blogs[0].createdAt) : undefined });

    // 1b. Superadmin-created custom pages (/p/:slug)
    for (const page of customPages) {
        add(`/p/${pathSlug(page.slug)}`, { lastmod: dates[`/p/${page.slug}`] });
    }

    // 1c. Published feature pages (/features/:slug)
    try {
        const { publishedPages, pathFor } = require('../utils/featurePages');
        for (const page of publishedPages(landing || {})) {
            add(pathFor(pathSlug(page.slug)), { lastmod: iso(page.updatedAt) });
        }
    } catch (featureErr) {
        console.error('[Sitemap] Error fetching feature pages:', featureErr.message);
    }

    // 2. Blog posts
    for (const blog of blogs) {
        const slug = String(blog.slug || '').trim();
        if (!slug) continue;
        const img = blog.coverImage
            ? (/^https?:\/\//i.test(blog.coverImage) ? blog.coverImage : `${baseUrl}${blog.coverImage.startsWith('/') ? '' : '/'}${blog.coverImage}`)
            : '';
        add(`/blog/${pathSlug(slug)}`, {
            lastmod: latest(blog.updatedAt, blog.createdAt),
            imageXml: imageEntry(img)
        });
    }

    // 3. Stores without a verified custom domain (those are listed in their own domain's sitemap)
    try {
        const stores = await WaStore.findAll({
            where: {
                isActive: true,
                [Op.or]: [
                    { customDomain: null },
                    { customDomain: '' },
                    { domainStatus: { [Op.ne]: 'verified' } },
                    { domainStatus: null }
                ]
            }
        });
        for (const store of stores) {
            if (!store.slug) continue;
            try {
                xml += await storeEntries(store, { onPlatform: true });
            } catch (storeErr) {
                console.error(`[Sitemap Platform] Store ${store.slug}:`, storeErr.message);
            }
        }
    } catch (err) {
        console.error('[Sitemap Platform] Error fetching store data:', err.message);
    }

    return `${xml}\n</urlset>`;
}

async function canonicalStoreHost(requestHost) {
    const host = requestHost.startsWith('www.') ? requestHost.slice(4) : requestHost;
    const store = await WaStore.findOne({
        where: { customDomain: [host, `www.${host}`], domainStatus: 'verified', isActive: true },
        attributes: ['customDomain']
    });
    return store ? storeDomainHost(store) : '';
}

// ─── Main Route: GET /sitemap.xml ─────────────────────────────────────────────
router.get('/', async (req, res) => {
    try {
        const requestHost = (
            req.headers['x-store-host'] || req.headers['x-forwarded-host'] || req.get('host') || ''
        ).toLowerCase().split(':')[0];

        res.header('Content-Type', 'application/xml; charset=utf-8');
        // Browsers and CDNs keep it for an hour, then may serve the old copy for a day while refreshing
        res.header('Cache-Control', 'public, max-age=3600, s-maxage=3600, stale-while-revalidate=86400');

        // If request is from a merchant custom domain, serve their isolated store sitemap
        if (!isPlatformHost(requestHost) && requestHost) {
            // The store's pages live on one host (www or not): a sitemap asked for on the other one
            // points to the right address, so it never lists URLs of a different host
            const canonical = await canonicalStoreHost(requestHost);
            if (canonical && canonical !== requestHost) {
                return res.redirect(301, `https://${canonical}/sitemap.xml`);
            }
            const xml = await buildStoreSitemapXml(requestHost);
            if (xml === null) {
                return res.status(404).type('text/plain').set('Cache-Control', 'public, max-age=300').send('No sitemap for this domain.');
            }
            return res.send(xml);
        }

        // Otherwise serve OneDash SaaS platform sitemap
        const baseUrl = await resolveBaseUrl(req);
        const xml = await buildPlatformSitemapXml(baseUrl);
        return res.send(xml);
    } catch (err) {
        console.error('[Sitemap] Error generating sitemap:', err);
        res.status(500).send('Error generating sitemap');
    }
});

// ─── Admin Route: POST /sitemap.xml/generate ──────────────────────────────────
// Manually persist platform sitemap to disk for static hosting fallback
router.post('/generate', [auth, admin], async (req, res) => {
    try {
        const baseUrl = await resolveBaseUrl(req);
        const xml = await buildPlatformSitemapXml(baseUrl);

        const targets = [
            path.join(__dirname, '../public/sitemap.xml'),
            path.join(__dirname, '../public/dist/sitemap.xml'),
            path.join(__dirname, '../../client/public/sitemap.xml')
        ];

        let writtenCount = 0;
        for (const target of targets) {
            try {
                const dir = path.dirname(target);
                if (target === targets[0] && !fs.existsSync(dir)) {
                    fs.mkdirSync(dir, { recursive: true });
                }
                if (fs.existsSync(dir)) {
                    fs.writeFileSync(target, xml, 'utf8');
                    writtenCount++;
                }
            } catch (writeErr) {
                console.warn(`[Sitemap] Could not write to ${target}:`, writeErr.message);
            }
        }

        const storeCount = (xml.match(/\/store\//g) || []).length;
        const totalUrls = (xml.match(/<loc>/g) || []).length;

        res.json({
            success: true,
            totalUrls,
            storeCount,
            savedLocations: writtenCount,
            message: `Platform sitemap generated with ${totalUrls} URLs (~${storeCount} store URLs) successfully.`
        });
    } catch (err) {
        console.error('Sitemap Generate Error:', err);
        res.status(500).json({ success: false, message: err.message || 'Error generating sitemap' });
    }
});

module.exports = router;
