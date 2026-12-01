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
const { storeBaseUrl, productUrl, categoryUrl, storeCategories, isStoreSearchable } = require('../utils/storeSeoMeta');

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

function imageEntry(url, title) {
    if (!url) return '';
    return `
        <image:image>
            <image:loc>${escapeXml(url)}</image:loc>
            <image:title>${escapeXml(title || '')}</image:title>
        </image:image>`;
}

function firstImage(product, base) {
    let images = product.imageUrls || [];
    if (typeof images === 'string') { try { images = JSON.parse(images); } catch (_) { images = []; } }
    const img = Array.isArray(images) ? images[0] : null;
    if (!img) return '';
    return img.startsWith('http') ? img : `${base}${img.startsWith('/') ? '' : '/'}${img}`;
}

// Store home, its categories and its in-stock products — the same URLs those pages call canonical.
// Skipped entirely when the store shouldn't be in search (see isStoreSearchable).
async function storeEntries(store) {
    if (!(await isStoreSearchable(store))) return '';
    const products = await WaProduct.findAll({
        where: { storeId: store.id, inStock: true },
        attributes: ['id', 'name', 'slug', 'category', 'imageUrls', 'updatedAt']
    });
    if (products.length === 0) return ''; // an empty store is a thin page
    const base = storeBaseUrl(store);
    const iso = (d) => (d ? new Date(d).toISOString() : undefined);

    let xml = urlEntry(base, { lastmod: iso(store.updatedAt) });
    const categories = new Set([...storeCategories(store), ...products.map(p => p.category).filter(Boolean)]);
    const withProducts = new Set(products.map(p => p.category).filter(Boolean));
    for (const cat of categories) {
        if (!withProducts.has(cat)) continue; // empty category pages are thin
        xml += urlEntry(categoryUrl(store, cat), { lastmod: iso(store.updatedAt) });
    }
    for (const product of products) {
        xml += urlEntry(productUrl(store, product), {
            lastmod: iso(product.updatedAt),
            imageXml: imageEntry(firstImage(product, base), product.name)
        });
    }
    return xml;
}

// ─── Helper: resolve base URL for platform ────────────────────────────────────
async function resolveBaseUrl(req) {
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
    const store = await WaStore.findOne({
        where: { customDomain: [lookupHostname, `www.${lookupHostname}`], isActive: true }
    });

    let xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"\n        xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">`;
    if (store) {
        try {
            xml += await storeEntries(store);
        } catch (err) {
            console.error('[Sitemap Store] Error building store entries:', err.message);
        }
    }
    return `${xml}\n</urlset>`;
}

// ─── Builder: OneDash Platform Sitemap ────────────────────────────────────────
// Served when Googlebot visits https://onedash.cloud/sitemap.xml
// Excludes any store that has a verified custom domain to prevent duplicate content.
async function buildPlatformSitemapXml(baseUrl) {
    // /login and /register are left out on purpose: they are app screens, not content pages,
    // and Google was showing /login as the main result for "onedash"
    const staticRoutes = ['/', '/pricing', '/blog', '/faq', '/about', '/contact', '/partner', '/privacy', '/terms', '/refund-policy'];

    let xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"\n        xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">`;

    // 1. Static pages (no lastmod: we don't track when they change)
    staticRoutes.forEach(r => { xml += urlEntry(`${baseUrl}${r}`); });

    // 1b. Superadmin-created custom pages (/p/:slug)
    try {
        const landing = await LandingPage.getSettings();
        for (const page of (Array.isArray(landing.customPages) ? landing.customPages : [])) {
            if (!page.slug) continue;
            xml += urlEntry(`${baseUrl}/p/${page.slug}`);
        }
    } catch (pagesErr) {
        console.error('[Sitemap] Error fetching custom pages:', pagesErr.message);
    }

    // 1c. Published feature pages (/features/:slug)
    try {
        const { publishedPages, pathFor } = require('../utils/featurePages');
        for (const page of publishedPages(await LandingPage.getSettings())) {
            xml += urlEntry(`${baseUrl}${pathFor(page.slug)}`, { lastmod: page.updatedAt || undefined });
        }
    } catch (featureErr) {
        console.error('[Sitemap] Error fetching feature pages:', featureErr.message);
    }

    // 2. Blog posts
    try {
        const blogs = await Blog.findAll({
            where: { isPublished: true },
            attributes: ['id', 'slug', 'title', 'coverImage', 'updatedAt']
        });
        for (const blog of blogs) {
            if (!blog.slug) continue;
            const img = blog.coverImage
                ? (blog.coverImage.startsWith('http') ? blog.coverImage : `${baseUrl}${blog.coverImage}`)
                : '';
            xml += urlEntry(`${baseUrl}/blog/${blog.slug}`, {
                lastmod: blog.updatedAt ? new Date(blog.updatedAt).toISOString() : undefined,
                imageXml: imageEntry(img, blog.title)
            });
        }
    } catch (err) {
        console.error('[Sitemap Platform] Error fetching blog data:', err.message);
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
                xml += await storeEntries(store);
            } catch (storeErr) {
                console.error(`[Sitemap Platform] Store ${store.slug}:`, storeErr.message);
            }
        }
    } catch (err) {
        console.error('[Sitemap Platform] Error fetching store data:', err.message);
    }

    return `${xml}\n</urlset>`;
}

// ─── Main Route: GET /sitemap.xml ─────────────────────────────────────────────
router.get('/', async (req, res) => {
    try {
        const requestHost = (
            req.headers['x-store-host'] || req.headers['x-forwarded-host'] || req.get('host') || ''
        ).toLowerCase().split(':')[0];

        res.header('Content-Type', 'application/xml; charset=utf-8');
        res.header('Cache-Control', 'public, max-age=3600'); // cache 1 hour

        // If request is from a merchant custom domain, serve their isolated store sitemap
        if (!isPlatformHost(requestHost) && requestHost) {
            const xml = await buildStoreSitemapXml(requestHost);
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
