require('dotenv').config();
// Alarm on any WhatsApp message sent without the outbound gateway (it would not be counted)
require('./services/outbound/guard').install();

// Capture uncaught exceptions/rejections BEFORE anything else
process.on('uncaughtException', (err) => {
    const msg = `[UNCAUGHT EXCEPTION] ${err.message}\n${err.stack}`;
    console.error(msg);
    try { require('fs').appendFileSync('crash.log', `${new Date().toISOString()} ${msg}\n`); } catch (e) { }
});
process.on('unhandledRejection', (reason, promise) => {
    const msg = `[UNHANDLED REJECTION] ${reason?.message || reason}\n${reason?.stack || ''}`;
    console.error(msg);
    try { require('fs').appendFileSync('crash.log', `${new Date().toISOString()} ${msg}\n`); } catch (e) { }
});

require('./utils/winston'); // Wire up file logging (captures all console.log/error/warn)
const express = require('express');
const cors = require('cors');
const http = require('http'); // NEW
const { initSocket } = require('./socket'); // NEW
const { sequelize, createDbIfNotExists } = require('./config/database');
const helmet = require('helmet');
const compression = require('compression');
const cookieParser = require('cookie-parser');
const csrfProtection = require('./middleware/csrf');
const { globalLimiter } = require('./middleware/rateLimiter');
const setupGuard = require('./middleware/setupGuard');

// Initialize Models to ensure Sequelize syncs them
require('./models/Addon');
require('./models/UserAddon');
require('./models/StoreItem');
require('./models/AppVersion');
require('./models/Form');
require('./models/FormResponse');
require('./models/PaymentSession');
require('./models/AiTokenLog'); // AI token usage event log
require('./models/ReferralReward'); // Dynamic referral payouts log
require('./models/TechPartnerEarning'); // Tech Partner commission log (user-apply model)
require('./models/TechPartner'); // B2B Tech Partner entity (admin-created)
require('./models/TechPartnerPayout'); // Commission payout log for B2B partners
require('./models/ContactMessage'); // Stores incoming messages from public Contact Us page
require('./models/ApiUsageLog');    // Logs every external /api/v1/* gateway call
require('./models/Vcard');          // Digital Business Card SaaS Module
require('./models/VcardEnquiry');   // vCard Leads/Enquiries
require('./models/VcardViewLog');   // vCard per-visit view logs (time-series analytics)
require('./models/WaStore');        // WhatsApp Store SaaS Module
require('./models/WaProduct');      // WhatsApp Store Products
require('./models/WaCategory');     // Store categories and subcategories with fixed ids
require('./models/WaOrder');        // WhatsApp Store Orders
require('./models/WaQuotation');    // WhatsApp Store Quotations (estimates + PDF)
require('./models/StoreCustomer');  // Store Customer Accounts (per-store end-customer auth)
require('./models/NfcCard');        // Physical NFC Products
require('./models/NfcOrder');       // Physical NFC Orders
require('./models/FlowExecutionLog'); // FlowBot execution analytics
require('./models/AutoTagRule');      // Auto-tagging rules engine
require('./models/QuickReply');       // QuickReplies model
require('./models/DeviceToken');      // Mobile Expo push tokens
require('./models/Invoice');           // GST Invoices (generated on every purchase)
require('./models/PolicyVersion');    // Append-only archive of published policy versions
require('./models/MessageBilling');   // Per-message source + Meta pricing category (usage page)
require('./models/WaUsageDaily');     // Daily snapshot of Meta pricing_analytics (usage page)
require('./models/OutboundMessage');  // Ledger of every outbound WhatsApp message (services/outbound)
require('./models/OutboundUsage');    // Plan allowance counter per owner per month

// Import Routes
const contactsRoute = require('./routes/contacts');
const templatesRoute = require('./routes/templates');
const messagesRoute = require('./routes/messages');
const dashboardRoute = require('./routes/dashboard');
const groupsRoute = require('./routes/groups');
const settingsRoute = require('./routes/settings');
const authRoute = require('./routes/auth');
const webhooksRoute = require('./routes/webhooks');
const adminRoute = require('./routes/admin');
const plansRoute = require('./routes/plans');
const purchasesRoute = require('./routes/purchases');
const supportRoute = require('./routes/support');
const notificationsRoute = require('./routes/notifications');
const whatsappAuthRoute = require('./routes/whatsappAuth');
const teamRoute = require('./routes/team');
const formsRoute = require('./routes/forms');

const app = express();
app.set('trust proxy', 1); // Trust first proxy (Coolify/Traefik)
const server = http.createServer(app); // NEW HTTP server

// Initialize WebSockets
initSocket(server);

// Middleware
app.use(helmet({
    crossOriginResourcePolicy: false,
    crossOriginOpenerPolicy: false, // Required: FB.login() popup needs to communicate back to parent window
    crossOriginEmbedderPolicy: false, // Required: Allow embedding cross-origin resources (FB SDK)
})); // Add HTTP security headers

// Gzip compression — reduces response sizes by ~75%
app.use(compression());

// ── Dynamic CORS for Custom Domain Support ───────────────────────────────────
// Allows API calls from:
//   1. The main platform frontend (FRONTEND_URL)
//   2. Any verified custom domain (e.g., www.amardryfruits.in) — cached 60s
//   3. Local development
// When a customer visits a store on their custom domain, the React SPA still
// makes API calls (add to cart, orders, etc.) with Origin: https://custom.domain.
// Without dynamic CORS, ALL those requests are blocked with a CORS error.
const _corsCache = { domains: new Set(), refreshedAt: 0 };
// Expose on process so the verify-domain route can bust the cache immediately
// when a domain is verified (avoids circular require between index.js and wastore.js)
process._btCorsCacheRef = _corsCache;

const _getAllowedOrigins = async () => {
    const now = Date.now();
    // Refresh the cache at most once every 60 seconds
    if (now - _corsCache.refreshedAt > 60_000) {
        try {
            const WaStoreModel = require('./models/WaStore');
            const { Op } = require('sequelize');
            const rows = await WaStoreModel.findAll({
                // Only allow stores whose custom domain has been verified.
                // Unverified domains could be set to any hostname (including evil.com)
                // and would otherwise let an attacker read authenticated API responses.
                where: { customDomain: { [Op.not]: null }, domainStatus: 'verified', isActive: true },
                attributes: ['customDomain'],
                raw: true,
            });
            _corsCache.domains = new Set(
                rows
                    .map(r => r.customDomain)
                    .filter(Boolean)
                    .flatMap(d => {
                        // Accept both www and non-www variants
                        const root = d.startsWith('www.') ? d.slice(4) : d;
                        return [`https://${root}`, `https://www.${root}`, `http://${root}`, `http://www.${root}`];
                    })
            );
            _corsCache.refreshedAt = now;
        } catch (e) {
            // Non-fatal — keep using last known set if DB fails
        }
    }
    return _corsCache.domains;
};

// Build the set of always-allowed platform origins from PLATFORM_DOMAIN.
// This covers the root domain + ALL subdomains (www, staging, api, etc.)
// so you never need to update CORS config when adding a subdomain.
const _platformDomainCors = (process.env.PLATFORM_DOMAIN || '').toLowerCase();

// EXTRA_CORS_ORIGINS: comma-separated list of additional allowed origins.
// Use during domain migration to allow a new domain alongside the primary one.
// Example: EXTRA_CORS_ORIGINS=https://onedash.cloud,https://staging.onedash.cloud
const _extraCorsOrigins = (process.env.EXTRA_CORS_ORIGINS || '')
    .split(',')
    .map(o => o.trim().toLowerCase())
    .filter(Boolean);

// EXTRA_PLATFORM_DOMAINS: comma-separated additional platform domains.
// Each domain and ALL its subdomains will be allowed (same logic as PLATFORM_DOMAIN).
// Example: EXTRA_PLATFORM_DOMAINS=onedash.cloud
const _extraPlatformDomains = (process.env.EXTRA_PLATFORM_DOMAINS || '')
    .split(',')
    .map(d => d.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, ''))
    .filter(Boolean);

function _isPlatformOrigin(origin) {
    if (!origin) return true;
    try {
        const { hostname } = new URL(origin);
        const h = hostname.toLowerCase();
        // Always allow localhost / 127.0.0.1
        if (h === 'localhost' || h === '127.0.0.1') return true;
        // Allow primary FRONTEND_URL (exact)
        const primary = process.env.FRONTEND_URL || '';
        if (primary && origin === primary) return true;
        // Allow root domain + all subdomains of PLATFORM_DOMAIN
        if (_platformDomainCors && (h === _platformDomainCors || h.endsWith(`.${_platformDomainCors}`))) return true;
        // Allow extra origins (exact match) — migration period
        const originLower = origin.toLowerCase();
        if (_extraCorsOrigins.some(o => o === originLower)) return true;
        // Allow extra platform domains + all their subdomains — migration period
        if (_extraPlatformDomains.some(d => h === d || h.endsWith(`.${d}`))) return true;
        // Built-in dual-domain support (both bluetick.cloud and onedash.cloud)
        if (h === 'bluetick.cloud' || h.endsWith('.bluetick.cloud')) return true;
        if (h === 'onedash.cloud' || h.endsWith('.onedash.cloud')) return true;
    } catch { }
    return false;
}


app.use(cors({
    origin: async (origin, callback) => {
        // Allow server-to-server calls (no Origin header) and same-origin requests
        if (!origin) return callback(null, true);

        // Allow localhost and all subdomains of PLATFORM_DOMAIN (covers staging automatically)
        if (_isPlatformOrigin(origin)) return callback(null, true);

        // Allow local development (http variants)
        if (origin.startsWith('http://localhost') || origin.startsWith('http://127.0.0.1')) {
            return callback(null, true);
        }

        // Check against verified merchant custom domains (cache refreshed every 60s)
        try {
            const allowed = await _getAllowedOrigins();
            if (allowed.has(origin)) return callback(null, true);
        } catch (e) { }

        // Not in the allowed list
        callback(new Error(`Not allowed by CORS: ${origin}`));
    },
    credentials: true,
    exposedHeaders: ['x-csrf-token']
}));

// Parse cookies — required for HttpOnly token auth
app.use(cookieParser());

// Apply Dynamic Rate Limiter
app.use('/api', globalLimiter);

// Parse JSON payloads strictly up to 5MB to prevent memory exhaustion
app.use(express.json({
    limit: '5mb',
    verify: (req, res, buf) => {
        req.rawBody = buf;
    }
}));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));
app.use(csrfProtection); // Apply CSRF protection globally (excluded routes are handled inside)

// ── Setup wizard — must be registered BEFORE setupGuard ─────────────────────
app.use('/api/setup', require('./routes/setup'));

// ── Block all other /api routes if setup is not complete ─────────────────────
app.use('/api', setupGuard);
const path = require('path');

// ── Keep the API host out of search results ──────────────────────────────────
// api.onedash.cloud (and staging-api.…) only serves data, but Google finds it through the Domain
// property and links in the app's code. Every answer from that host says "noindex", except
// uploaded images (they may be shown in image search) and the sitemap and robots.txt files.
// Pages on onedash.cloud and merchant domains arrive with their own host (X-Store-Host /
// X-Forwarded-Host) and are not affected.
const { isApiHost, requestHost } = require('./utils/apiHost');
app.use((req, res, next) => {
    if (isApiHost(requestHost(req)) && !/^\/(uploads\/|sitemap[^/]*\.xml$|robots\.txt$)/.test(req.path)) {
        res.set('X-Robots-Tag', 'noindex, nofollow');
    }
    next();
});

// Serve uploaded files — storageProvider saves to server/public/uploads
app.use('/uploads', (req, res, next) => {
    res.set('Cross-Origin-Resource-Policy', 'cross-origin');
    res.set('Access-Control-Allow-Origin', '*');
    // Remove Helmet security headers that break iframe/PDF embedding
    res.removeHeader('Content-Security-Policy');
    res.removeHeader('X-Frame-Options');
    // Cache uploaded assets for 1 year — filenames are content-unique so cache-busting is automatic
    res.set('Cache-Control', 'public, max-age=31536000, immutable');
    next();
}, express.static(path.join(__dirname, 'public/uploads')));

// Serve dynamic SEO endpoints before static dist fallback
app.use('/sitemap.xml', require('./routes/sitemap'));
app.use('/robots.txt', require('./routes/robots'));
app.use('/llms.txt', require('./routes/llms'));
app.get('/store/:slug/llms.txt', (req, res, next) => {
    req.url = `/store/${req.params.slug}`;
    require('./routes/llms')(req, res, next);
});

// Serve built React frontend (only if dist exists — i.e. in Docker/production build)
const distPath = path.join(__dirname, 'public/dist');
const distIndex = path.join(distPath, 'index.html');
const fs = require('fs');

// client/index.html ships generic OneDash SEO tags (title, description, canonical, OG,
// Organization/WebSite/SoftwareApplication JSON-LD, llms.txt links). When a page injects its
// own tags *after* them, crawlers see two of each and usually pick the first, which means a
// store shows up in Google as "OneDash". Strip the generic ones, then add the page-specific tags.
function withPageHeadTags(html, injections) {
    const stripped = html
        .replace(/<title>[\s\S]*?<\/title>/i, '')
        .replace(/<meta\s+name=["']description["'][^>]*>/gi, '')
        .replace(/<link\s+rel=["']canonical["'][^>]*>/gi, '')
        .replace(/<meta\s+property=["']og:[^"']*["'][^>]*>/gi, '')
        .replace(/<meta\s+name=["']twitter:[^"']*["'][^>]*>/gi, '')
        .replace(/<link\s+rel=["'](?:alternate|help)["']\s+type=["']text\/markdown["'][^>]*>/gi, '')
        .replace(/<script\s+type=["']application\/ld\+json["']\s*>[\s\S]*?<\/script>/gi, '');
    return stripped.replace('</head>', () => `${injections.filter(Boolean).join('\n  ')}\n</head>`);
}

if (fs.existsSync(distIndex)) {
    app.use(express.static(distPath, {
        maxAge: '1y',
        // /about → about.html: public pages have their own copy with page-specific SEO tags
        extensions: ['html'],
        setHeaders: (res, filePath) => {
            // Don't cache HTML (index.html and the per-page copies) so updates always reach the user
            if (filePath.endsWith('.html')) {
                res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
            }
            // Assets built by Vite have content hashes — safe to cache forever.
            else if (filePath.includes('/assets/')) {
                res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');

                // Serve pre-compressed Brotli files generated by vite-plugin-compression.
                // Express doesn't auto-detect .br / .gz companion files, so we set the
                // Content-Encoding header manually when the Accept-Encoding matches.
                const acceptEncoding = res.req?.headers?.['accept-encoding'] || '';
                if (filePath.endsWith('.br')) {
                    // Direct .br file request — always Brotli
                    res.setHeader('Content-Encoding', 'br');
                    res.setHeader('Content-Type', filePath.endsWith('.css.br') ? 'text/css' : 'application/javascript');
                } else if (filePath.endsWith('.gz')) {
                    res.setHeader('Content-Encoding', 'gzip');
                    res.setHeader('Content-Type', filePath.endsWith('.css.gz') ? 'text/css' : 'application/javascript');
                }
            }
        }
    }));
}

// System Protection Middleware
app.use('/api', require('./middleware/systemCheck'));

// Routes
app.use('/api/contacts', contactsRoute);
app.use('/api/templates', templatesRoute);
app.use('/api/messages', messagesRoute);
app.use('/api/dashboard', dashboardRoute);
app.use('/api/groups', groupsRoute);
app.use('/api/settings', settingsRoute);
app.use('/api/auth', authRoute);
app.use('/api/whatsapp/auth', whatsappAuthRoute);
app.use('/api/team', teamRoute);
app.use('/api/forms', formsRoute);

// Excusive API v1 Routing for External Developers
app.use('/api/webhooks', webhooksRoute);
app.use('/api/admin', adminRoute);
app.use('/api/admin/addons', require('./routes/adminAddons'));
app.use('/api/admin/store', require('./routes/adminStore')); // NEW
app.use('/api/addons', require('./routes/addons')); // NEW user marketplace endpoint
app.use('/api/store', require('./routes/store')); // NEW user store endpoint
app.use('/api/plans', plansRoute);
app.use('/api/purchases', purchasesRoute);
app.use('/api/notifications', notificationsRoute); // NEW
app.use('/api/admin-notifications', require('./routes/adminNotifications')); // NEW
app.use('/api/support', supportRoute); // NEW
app.use('/api/landing', require('./routes/landing'));
app.use('/api/seo-render', require('./routes/seoRender')); // page text for crawlers, fetched by nginx
app.use('/api/checkout', require('./routes/checkout'));
// Google Search Console HTML verification file — served dynamically from DB
// Google verifies by fetching: https://yourdomain.com/<token>.html
// The token stored in LandingPage.seo.googleVerificationToken is used as both the filename and content
app.get('/:token.html', async (req, res, next) => {
    try {
        const token = req.params.token;
        if (!token || token.length < 15) return next();
        const LandingPage = require('./models/LandingPage');
        const settings = await LandingPage.getSettings();
        const storedToken = settings?.seo?.googleVerificationToken || settings?.seo?.googleSiteVerification;
        if (storedToken && token === storedToken) {
            res.type('text/html');
            return res.send(storedToken);
        }
        next(); // Not a matching token — fall through to static files or SPA
    } catch (err) {
        next();
    }
});
app.use('/api/system', require('./routes/system')); // NEW // NEW
app.use('/api/billing', require('./routes/billing')); // NEW
app.use('/api/invoices', require('./routes/invoices')); // Invoice management & downloads
app.use('/api/devices', require('./routes/devices')); // Mobile push token registration
app.use('/api/account', require('./routes/account')); // owner self-service account deletion (30-day grace)
app.use('/api/calls', require('./routes/calls')); // WhatsApp voice calling (mobile app)
app.use('/api/labels', require('./routes/labels')); // NEW
app.use('/api/coupons', require('./routes/coupons')); // NEW
app.use('/api/versioning', require('./routes/versioning')); // Versioning & Changelog
app.use('/api/whatsapp/chat', require('./routes/chat')); // Renamed from WhatsApp Inbox
app.use('/api/whatsapp/meta-analytics', require('./routes/metaAnalytics')); // Meta Usage & Spend Analytics
app.use('/api/whatsapp', whatsappAuthRoute); // WhatsApp Graph API Auth

app.use('/api/flows', require('./routes/flows')); // NEW FlowBot routes
app.use('/api/integrations', require('./routes/integrations')); // NEW Developer Ecosystem
app.use('/api/referrals', require('./routes/referrals')); // Referral System
app.use('/api/partner', require('./routes/partner')); // B2B Tech Partner tracking & application
app.use('/api/admin/tech-partners', require('./routes/adminTechPartners')); // B2B Tech Partner CRUD & payouts
app.use('/api/contact', require('./routes/contact')); // Public Contact Us form endpoints
app.use('/api/ctwa', require('./routes/ctwa')); // CTWA Ads Analytics & OAuth
app.use('/api/meta-ads', require('./routes/meta-ads')); // Meta Ads Maker
app.use('/api/meta-ads-webhook', require('./routes/meta-ads-webhook')); // Meta Ads Webhook
app.use('/api/store-customer/:storeSlug', require('./routes/storeCustomerAuth')); // Store Customer Auth
app.use('/api/vcards', require('./routes/vcards')); // Digital Business Card Config
app.use('/api/wastore/:storeId/quotations', require('./routes/wastoreQuotations')); // Store Quotations (CRUD + PDF)
app.use('/api/wastore/:storeId/customers', require('./routes/wastoreCustomerPassword')); // Owner resets a store customer's password
app.use('/api/wastore/:storeId/categories', require('./routes/wastoreCategories')); // Owner edits categories by id (converted stores)
app.use('/api/wastore', require('./routes/wastore')); // WhatsApp Store Config
app.use('/api/feeds', require('./routes/productFeed')); // Google Merchant / Meta catalogue product feeds
app.use('/api/media', require('./routes/media')); // Media Gallery & Quota Management

app.use('/api/admin/nfc', require('./routes/adminNfc')); // Admin NFC Management
app.use('/api/nfc', require('./routes/nfc')); // User NFC Portal
app.use('/n', require('./routes/publicNfc')); // Public NFC scan redirect

app.use('/api/v1', require('./routes/apiV1')); // External Developer REST API
app.use('/api/auto-tag-rules', require('./routes/autoTagRules')); // Auto-Tagging Engine

// Webhook for Meta WhatsApp pushes
app.use('/api/webhook', require('./routes/webhook')); // NEW

// Public pages (Privacy Policy, Terms) — no auth required, for Meta App Live Mode
app.use('/', require('./routes/privacy'));

// Image Resize Proxy — free self-hosted alternative to Cloudflare Image Transformations
// Resizes CDN images on-demand with Sharp; results cached at Cloudflare edge for 1 year
app.use('/api/img', require('./routes/imgProxy'));

// Health check endpoint for Railway / Docker healthcheck
app.get('/api/health', (req, res) => {
    res.status(200).json({ status: 'ok', timestamp: new Date().toISOString() });
});

// ── Global Express Error Handler ─────────────────────────────────────────────
// Catches any unhandled errors thrown by route handlers and fires a WA admin alert.
// Rate-limited to 1 alert per error message per 5 minutes to prevent spam.
const _sysErrCooldown = new Map();
app.use(async (err, req, res, next) => {
    console.error('[GLOBAL ERROR HANDLER]', err.message, err.stack);

    // Fire WA admin alert (rate-limited per error message, 5 min cooldown)
    try {
        const errKey = err.message?.substring(0, 80) || 'unknown';
        const lastFired = _sysErrCooldown.get(errKey);
        const fiveMinutesAgo = Date.now() - 5 * 60 * 1000;
        if (!lastFired || lastFired < fiveMinutesAgo) {
            _sysErrCooldown.set(errKey, Date.now());
            const { sendAdminAlert } = require('./services/systemMessenger');
            const AdminNotification = require('./models/AdminNotification');

            await AdminNotification.create({
                type: 'SYSTEM_ERROR',
                message: `Server error on ${req.method} ${req.path}`,
                data: { error: err.message?.substring(0, 500) || 'Unknown error' }
            });

            await sendAdminAlert('system_error', `Server error on ${req.method} ${req.path}`, {
                error: `${err.message?.substring(0, 200) || 'Unknown error'}`
            });
        }
    } catch (alertErr) {
        console.error('[GLOBAL ERROR HANDLER] Failed to send WA alert:', alertErr.message);
    }

    if (res.headersSent) return next(err);
    res.status(err.status || 500).json({ error: err.message || 'Internal Server Error' });
});

app.get('/health', (req, res) => {
    res.status(200).send('Bluetick Backend Running (PostgreSQL)');
});

// SPA catch-all — serve React index.html for all non-API routes (enables React Router)
// This MUST come after all API routes
if (fs.existsSync(distIndex)) {
    // ── /store/:slug — inject LCP preload + OG meta so the hero image is discoverable ──
    // Lighthouse flags "Request is not discoverable in initial document" because React renders
    // the hero slide image via JS. This route reads the store from the DB and injects a
    // <link rel="preload"> in the <head> BEFORE serving the HTML, so the browser's preload
    // scanner finds the image in the raw HTML response.
    // It also embeds initial store+products data to eliminate the API call on first render,
    // cutting the LCP "resource load delay" from ~2,600ms to ~100ms on mobile.

    // In-memory cache: slug → verified customDomain (or null). Avoids a full DB round-trip
    // on every hit to /store/:slug when the store has already redirected once.
    // TTL: 5 minutes. Stale entries are evicted lazily on next read.
    const _slugDomainCache = new Map();
    const _SLUG_CACHE_TTL = 5 * 60 * 1000;

    app.get('/store/:slug', async (req, res) => {
        try {
            const { slug } = req.params;
            const WaStore = require('./models/WaStore');
            const WaProduct = require('./models/WaProduct');
            // warmCache is exported from imgProxy — used to pre-warm the LCP image
            // cache BEFORE the browser even receives the HTML.
            const { warmCache } = require('./routes/imgProxy');

            // ── Fast-path: serve the 301 from cache without hitting the DB ──────────
            // On first miss the full DB query below populates the cache; on subsequent
            // hits within the TTL we skip the query entirely and redirect in <1ms.
            if (req.query.editor !== 'true') {
                const cached = _slugDomainCache.get(slug);
                if (cached && cached.expiresAt > Date.now() && cached.customDomain) {
                    res.set('Cache-Control', 'public, max-age=300, stale-while-revalidate=600');
                    return res.redirect(301, `https://${cached.customDomain}`);
                }
            }

            const store = await WaStore.findOne({
                where: { slug, isActive: true }
            });

            // Populate the cache from the DB result (store null = no redirect, still cached)
            if (req.query.editor !== 'true') {
                const customDomain = (store?.customDomain && store?.domainStatus === 'verified')
                    ? store.customDomain : null;
                _slugDomainCache.set(slug, { customDomain, expiresAt: Date.now() + _SLUG_CACHE_TTL });
            }

            // If store has a verified custom domain, permanently redirect public visitors
            // from the platform subpath (onedash.cloud/store/slug) to their custom domain.
            // Preserves editor iframe access (?editor=true) inside the admin visual editor.
            // Cache-Control: browsers and CDN will cache this redirect for 5 minutes,
            // making repeat visits truly instant without hitting the server at all.
            if (store && store.customDomain && store.domainStatus === 'verified' && req.query.editor !== 'true') {
                res.set('Cache-Control', 'public, max-age=300, stale-while-revalidate=600');
                return res.redirect(301, `https://${store.customDomain}`);
            }

            let html = fs.readFileSync(distIndex, 'utf8');

            if (store) {
                // Determine LCP image URL immediately (needed for warmCache)
                const slides = Array.isArray(store.heroSlides) ? store.heroSlides : [];
                let lcpImageUrl = slides[0]?.imageUrl || store.coverImage || store.logo;

                // Run products DB query and LCP image cache warming IN PARALLEL.
                // warmCache() fires a background resize so that by the time the browser
                // receives the HTML and fires the <link rel="preload"> request, the image
                // is already in L1/L2 cache and responds in <5ms instead of ~1100ms.
                const [{ count: totalProducts, rows: products }] = await Promise.all([
                    WaProduct.findAndCountAll({
                        where: { storeId: store.id },
                        order: [['createdAt', 'DESC']],
                        limit: 24
                    }),
                    // Fire-and-forget warm — does NOT block HTML if it fails or is slow
                    lcpImageUrl ? warmCache(lcpImageUrl, { width: 800, quality: 92, format: 'webp', fit: 'contain' }).catch(() => { }) : Promise.resolve()
                ]);

                const injections = [];
                if (lcpImageUrl) {
                    // Build the image proxy URL for the LCP hero image.
                    // MUST match exactly what cdnImg(url, { width: 800 }) produces on the client
                    // so the browser's <link rel="preload"> cache hits when React renders the <img>.
                    //
                    // cdnImage.js generates:
                    //   ${VITE_API_URL}/api/img?url=${encoded}&w=800&q=82&f=webp&fit=contain
                    //
                    // We replicate that here on the server side.
                    const CDN_HOST = process.env.CDN_HOST || 'cdn.bluetick.cloud';
                    const apiBase = process.env.VITE_API_URL || process.env.APP_URL || process.env.FRONTEND_URL || 'http://localhost:5000';

                    let preloadUrl = lcpImageUrl;
                    // Escape to prevent HTML parser breakage
                    const safeUrl = preloadUrl.replace(/&/g, "&amp;").replace(/"/g, "&quot;");

                    // Hero image preload — fetchpriority=high tells browser this is the LCP image
                    injections.push(`<link rel="preload" as="image" href="${safeUrl}" fetchpriority="high">`);

                    // Preconnect to the proxy/CDN origin so DNS+TLS is established early
                    try {
                        const proxyOrigin = new URL(preloadUrl).origin;
                        injections.push(`<link rel="preconnect" href="${proxyOrigin}" crossorigin>`);
                        injections.push(`<link rel="dns-prefetch" href="${proxyOrigin}">`);
                    } catch (e) { }
                }

                // OG / SEO meta tags for social sharing & search engines
                const title = store.name ? `${store.name} | Shop Online` : 'Online Store';
                const desc = store.description || `Shop at ${store.name || 'our store'} — fast checkout via WhatsApp.`;
                const ogImg = store.logo || lcpImageUrl || '';

                injections.push(`<title>${title}</title>`);
                injections.push(`<meta name="description" content="${desc.replace(/"/g, '&quot;').substring(0, 160)}">`);
                injections.push(`<meta property="og:title" content="${title}">`);
                injections.push(`<meta property="og:description" content="${desc.replace(/"/g, '&quot;').substring(0, 200)}">`);
                if (ogImg) injections.push(`<meta property="og:image" content="${ogImg}">`);
                injections.push(`<meta property="og:type" content="website">`);

                // Inject head tags (replacing the generic OneDash ones from index.html)
                html = withPageHeadTags(html, injections);

                // ── Convert render-blocking CSS to non-blocking ────────────────────────────
                // Vite emits <link rel="stylesheet"> which blocks all painting until the full
                // 55KB CSS file downloads and parses (Lighthouse: "Eliminate render-blocking
                // resources"). For public store pages we:
                //   1. Swap the blocking link to a preloaded/async link
                //   2. Inject inline critical CSS so the skeleton renders immediately
                // This eliminates the 950ms render-blocking delay on the LCP path.
                // NOTE: Only applied to /store/:slug — dashboard pages keep blocking CSS
                // because they need full styles before any content renders.

                const CRITICAL_STORE_CSS = `<style id="critical-store">
/* Reset — prevents layout shift before Tailwind loads */
*,::before,::after{box-sizing:border-box;border-width:0;border-style:solid;border-color:#e5e7eb}
html{line-height:1.5;-webkit-text-size-adjust:100%;tab-size:4}
body{margin:0;font-family:ui-sans-serif,system-ui,-apple-system,sans-serif;-webkit-font-smoothing:antialiased}
/* Layout primitives used by skeleton */
.flex{display:flex}.flex-col{flex-direction:column}
.min-h-screen{min-height:100vh}.w-full{width:100%}.h-full{height:100%}
.relative{position:relative}.absolute{position:absolute}.inset-0{inset:0}
.overflow-hidden{overflow:hidden}.overflow-x-hidden{overflow-x:hidden}
/* Hero skeleton — aspect-[2/1] exactly matches the store hero */
.aspect-\\[2\\/1\\]{aspect-ratio:2/1}
/* Product grid skeleton */
.grid{display:grid}.grid-cols-2{grid-template-columns:repeat(2,minmax(0,1fr))}
.gap-4{gap:1rem}.aspect-square{aspect-ratio:1/1}
.max-w-7xl{max-width:80rem}.mx-auto{margin-left:auto;margin-right:auto}
.px-4{padding-left:1rem;padding-right:1rem}.py-8{padding-top:2rem;padding-bottom:2rem}
/* Skeleton colors */
.bg-gray-50{background-color:#f9fafb}.bg-gray-200{background-color:#e5e7eb}
.rounded-2xl{border-radius:1rem}
/* Skeleton pulse animation */
@keyframes pulse{0%,100%{opacity:1}50%{opacity:.5}}
.animate-pulse{animation:pulse 2s cubic-bezier(.4,0,.6,1) infinite}
/* Hero image: display:block prevents inline gap */
img{display:block;vertical-align:middle}
/* Object-fit for hero image */
.object-contain{object-fit:contain}.object-cover{object-fit:cover}
/* Fadeshow animations */
@keyframes fadeIn{from{opacity:0}to{opacity:1}}
@keyframes slideInLeft{from{opacity:0;transform:translateX(-30px)}to{opacity:1;transform:translateX(0)}}
@keyframes fadeSlideDown{from{opacity:0;transform:translateY(-12px)}to{opacity:1;transform:translateY(0)}}
.animate-fade-in{animation:fadeIn .5s ease both}
.animate-slide-in-left{animation:slideInLeft .5s ease both}
.animate-fade-slide-down{animation:fadeSlideDown .4s ease both}
</style>`;

                // Convert blocking stylesheet to async — media="print" swap is more reliable
                // than the onload trick across all browsers and Lighthouse versions.
                // Regex matches the href first, then checks for rel="stylesheet" to guarantee
                // it works regardless of Vite's attribute ordering.
                html = html.replace(
                    /<link\b[^>]*href="(\/assets\/index-[^"]+\.css)"[^>]*>/,
                    (match, href) => {
                        // Only replace if it's actually the stylesheet link
                        if (!match.includes('rel="stylesheet"')) return match;

                        return [
                            CRITICAL_STORE_CSS,
                            // media="print" makes browser treat it as non-render-blocking;
                            // onload swaps it to "all" once downloaded — zero FOUC with critical CSS above.
                            `<link rel="stylesheet" href="${href}" media="print" onload="this.media='all'">`,
                            // Preload ensures the full CSS is still fetched at HIGH priority
                            `<link rel="preload" as="style" href="${href}">`,
                            // Fallback for no-JS browsers
                            `<noscript><link rel="stylesheet" href="${href}"></noscript>`
                        ].join('\n');
                    }
                );

                // This eliminates the 2,600ms+ "resource load delay" caused by:
                //   JS bundle parse → API call → setStore() → image starts loading
                // With embedded data: HTML arrives → preload starts immediately → React reads
                // window.__STORE_INITIAL_DATA__ → renders with data → image already cached.
                const storeJson = store.toJSON();
                const productsJson = products.map(p => p.toJSON());

                // Safely encode to prevent XSS via </script> in store content
                const safeJson = JSON.stringify({ store: storeJson, products: productsJson, totalProducts })
                    .replace(/</g, '\\u003c')
                    .replace(/>/g, '\\u003e')
                    .replace(/&/g, '\\u0026');

                // Insert before the first <script type="module"> (the React entry point)
                html = html.replace(
                    /<script type="module"/,
                    `<script>window.__STORE_INITIAL_DATA__=${safeJson};</script>\n  <script type="module"`
                );
            }

            res.set('Content-Type', 'text/html; charset=utf-8');
            // Allow CDN (Cloudflare) to cache the store page for 60s — stale-while-revalidate
            // for 10 minutes. This means repeat visitors get a near-instant response from
            // the edge while data stays reasonably fresh.
            res.set('Cache-Control', 'public, max-age=60, stale-while-revalidate=600');
            res.send(html);
        } catch (err) {
            console.error('[Store SSR Preload] Error:', err.message);
            res.sendFile(distIndex); // Fallback to plain SPA
        }
    });

    // ── Landing Page SSR — inject full OG/meta into index.html for bots & crawlers ──
    // Social crawlers (WhatsApp, Facebook, LinkedIn, Twitter) do NOT run JavaScript.
    // This route reads LandingPage.seo from DB and injects all meta tags directly
    // into the raw HTML before serving it, so link previews work on every platform.
    app.get('/', async (req, res) => {
        // Only intercept if the dist build exists; otherwise fall through to API/dev
        try {
            const LandingPage = require('./models/LandingPage');
            const settings = await LandingPage.getSettings();
            const seo = settings?.seo || {};
            const brand = settings?.brand || {};
            const baseUrl = process.env.BASE_URL || `${req.protocol}://${req.get('host')}`;

            const e = (str) => (str || '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
            const title       = e(seo.title || brand.name || 'OneDash');
            const description = e((seo.description || '').substring(0, 160));
            const ogTitle     = e(seo.socialTitle || seo.title || brand.name || 'OneDash');
            const ogDesc      = e((seo.socialDescription || seo.description || '').substring(0, 200));
            const ogImage     = e(seo.ogImage || '');
            const canonical   = e(seo.canonicalUrl || baseUrl);
            const robots      = e(seo.robots || 'index, follow');
            const twitterCard = e(seo.twitterCard || 'summary_large_image');

            const injections = [
                `<title>${title}</title>`,
                `<meta name="description" content="${description}">`,
                `<meta name="robots" content="${robots}">`,
                seo.keywords ? `<meta name="keywords" content="${e(seo.keywords)}">` : '',
                seo.googleVerificationToken ? `<meta name="google-site-verification" content="${e(seo.googleVerificationToken)}">` : '',
                `<link rel="canonical" href="${canonical}">`,
                // ── Performance: LCP preload for the hero OG image ──────────────
                // If the landing page has an OG image set, preload it immediately.
                // This eliminates the render-blocking delay where the browser had to
                // wait for React to hydrate before it discovered the hero image URL.
                ogImage ? `<link rel="preload" as="image" href="${ogImage}" fetchpriority="high">` : '',
                // DNS prefetch for external image hosts used on the landing page
                // (testimonial avatars, meta-icon.svg served from CDN, etc.)
                `<link rel="dns-prefetch" href="https://images.unsplash.com">`,
                `<link rel="dns-prefetch" href="https://i.pravatar.cc">`,
                // Open Graph
                `<meta property="og:type" content="website">`,
                `<meta property="og:site_name" content="${title}">`,
                `<meta property="og:title" content="${ogTitle}">`,
                `<meta property="og:description" content="${ogDesc}">`,
                ogImage ? `<meta property="og:image" content="${ogImage}">` : '',
                `<meta property="og:url" content="${canonical}">`,
                // Twitter Card
                `<meta name="twitter:card" content="${twitterCard}">`,
                `<meta name="twitter:title" content="${ogTitle}">`,
                `<meta name="twitter:description" content="${ogDesc}">`,
                ogImage ? `<meta name="twitter:image" content="${ogImage}">` : '',
                // JSON-LD: Organization
                `<script type="application/ld+json">${JSON.stringify({
                    '@context': 'https://schema.org',
                    '@type': 'Organization',
                    name: seo.title || brand.name || 'OneDash',
                    url: baseUrl,
                    logo: '',
                    description: seo.description || '',
                    sameAs: Object.values(seo.socialLinks || {}).filter(Boolean),
                }).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026')}</script>`,
                // JSON-LD: WebSite
                `<script type="application/ld+json">${JSON.stringify({
                    '@context': 'https://schema.org',
                    '@type': 'WebSite',
                    name: seo.title || brand.name || 'OneDash',
                    url: baseUrl,
                }).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026')}</script>`,
            ].filter(Boolean);

            let html = fs.readFileSync(distIndex, 'utf8');
            html = html.replace('</head>', `${injections.join('\n  ')}\n</head>`);

            res.set('Content-Type', 'text/html; charset=utf-8');
            res.set('Cache-Control', 'public, max-age=60, stale-while-revalidate=300');
            res.send(html);
        } catch (err) {
            console.error('[Landing SSR] Error:', err.message);
            res.sendFile(distIndex);
        }
    });

    // ── Blog Post SSR — inject full OG/meta + Article JSON-LD for social bots ──
    // When WhatsApp, Facebook, Twitter bots hit /blog/:slug, they need OG tags
    // in the raw HTML (they don't execute JS). This reads the blog from DB and
    // injects all social meta tags before serving the SPA shell.
    app.get('/blog/:slug', async (req, res) => {
        try {
            const Blog = require('./models/Blog');
            const LandingPage = require('./models/LandingPage');

            const [blog, landingSettings] = await Promise.all([
                Blog.findOne({ where: { slug: req.params.slug, isPublished: true } }),
                LandingPage.getSettings(),
            ]);

            let html = fs.readFileSync(distIndex, 'utf8');

            if (blog) {
                const baseUrl   = process.env.BASE_URL || `${req.protocol}://${req.get('host')}`;
                const blogUrl   = `${baseUrl}/blog/${blog.slug}`;
                const siteName  = landingSettings?.seo?.title || landingSettings?.brand?.name || 'Blog';
                const e = (str) => (str || '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

                const title       = e(blog.metaTitle || blog.title);
                const description = e((blog.metaDescription || blog.excerpt || '').substring(0, 160));
                const ogImage     = e(blog.coverImage || '');
                const keywords    = Array.isArray(blog.keywords) ? blog.keywords.join(', ') : '';

                const injections = [
                    `<title>${title} | ${e(siteName)}</title>`,
                    `<meta name="description" content="${description}">`,
                    `<meta name="robots" content="index, follow">`,
                    keywords ? `<meta name="keywords" content="${e(keywords)}">` : '',
                    `<link rel="canonical" href="${e(blogUrl)}">`,
                    // Open Graph
                    `<meta property="og:type" content="article">`,
                    `<meta property="og:site_name" content="${e(siteName)}">`,
                    `<meta property="og:title" content="${title}">`,
                    `<meta property="og:description" content="${description}">`,
                    ogImage ? `<meta property="og:image" content="${ogImage}">` : '',
                    `<meta property="og:url" content="${e(blogUrl)}">`,
                    blog.createdAt ? `<meta property="article:published_time" content="${new Date(blog.createdAt).toISOString()}">` : '',
                    blog.updatedAt ? `<meta property="article:modified_time" content="${new Date(blog.updatedAt).toISOString()}">` : '',
                    // Twitter Card
                    `<meta name="twitter:card" content="summary_large_image">`,
                    `<meta name="twitter:title" content="${title}">`,
                    `<meta name="twitter:description" content="${description}">`,
                    ogImage ? `<meta name="twitter:image" content="${ogImage}">` : '',
                    // JSON-LD: Article
                    `<script type="application/ld+json">${JSON.stringify({
                        '@context': 'https://schema.org',
                        '@type': 'Article',
                        headline: blog.metaTitle || blog.title,
                        description: blog.metaDescription || blog.excerpt || '',
                        image: blog.coverImage ? [blog.coverImage] : [],
                        url: blogUrl,
                        datePublished: blog.createdAt,
                        dateModified: blog.updatedAt,
                        author: { '@type': 'Person', name: 'Admin' },
                        publisher: {
                            '@type': 'Organization',
                            name: siteName,
                            logo: { '@type': 'ImageObject', url: landingSettings?.brand?.logo || '' },
                        },
                        keywords: keywords,
                        mainEntityOfPage: { '@type': 'WebPage', '@id': blogUrl },
                    }).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026')}</script>`,
                ].filter(Boolean);

                html = html.replace('</head>', `${injections.join('\n  ')}\n</head>`);
            }

            res.set('Content-Type', 'text/html; charset=utf-8');
            res.set('Cache-Control', 'public, max-age=120, stale-while-revalidate=600');
            res.send(html);
        } catch (err) {
            console.error('[Blog SSR] Error:', err.message);
            res.sendFile(distIndex);
        }
    });

    // ── Custom Domain SSR Middleware ─────────────────────────────────────────────
    // When a visitor arrives via a custom domain (e.g., www.mystore.com), this
    // middleware resolves the domain → store mapping and serves the same
    // SSR-optimized HTML (LCP preload, OG meta, embedded data) as /store/:slug.
    // MUST come before the generic SPA catch-all.
    // Platform domain is configured via PLATFORM_DOMAIN env var (e.g. "bluetick.cloud" or "myapp.com").
    // Subdomains (staging.myapp.com, www.myapp.com) are matched automatically.
    // Changing domains requires only updating the env var — no code change needed.
    const _platformDomain = (process.env.PLATFORM_DOMAIN || 'bluetick.cloud').toLowerCase();

    const PLATFORM_HOSTS = new Set(['localhost', '127.0.0.1']);

    function isPlatformHost(hostname) {
        if (!hostname) return true;
        if (PLATFORM_HOSTS.has(hostname)) return true;
        // Direct IP access (e.g. Coolify raw IP or sslip.io)
        if (/^(\d{1,3}\.){3}\d{1,3}$/.test(hostname)) return true;
        // PaaS / Dynamic DNS domains — never a merchant's custom domain
        const paas = ['sslip.io', 'nip.io', 'traefik.me', 'ngrok.io', 'ngrok-free.app', 'railway.app', 'onrender.com', 'vercel.app'];
        if (paas.some(p => hostname.includes(p))) return true;
        // PLATFORM_DOMAIN env var: matches exact domain and all its subdomains
        if (hostname === _platformDomain || hostname.endsWith(`.${_platformDomain}`)) return true;
        // Check extra platform domains (EXTRA_PLATFORM_DOMAINS env var)
        if (_extraPlatformDomains.some(d => hostname === d || hostname.endsWith(`.${d}`))) return true;
        // Built-in dual-domain support (both bluetick.cloud and onedash.cloud are platform domains)
        if (hostname === 'bluetick.cloud' || hostname.endsWith('.bluetick.cloud') || hostname.includes('bluetick.cloud')) return true;
        if (hostname === 'onedash.cloud' || hostname.endsWith('.onedash.cloud') || hostname.includes('onedash.cloud')) return true;
        return false;
    }

    app.get(/.*/, async (req, res, next) => {
        // Skip API routes — they're handled by their own routers
        if (req.path.startsWith('/api/') || req.path.startsWith('/uploads/') || req.path.startsWith('/n/')) {
            return next();
        }

        // x-forwarded-host is set by our Cloudflare Worker, which rewrites custom domain
        // traffic to api.PLATFORM_DOMAIN while preserving the original domain in this header.
        // Fallback to req.hostname for direct traffic (e.g. testing without the Worker).
        const hostname = (req.headers['x-forwarded-host'] || req.hostname || req.headers.host || '').split(':')[0].toLowerCase();

        // Skip platform domains and local development (reads PLATFORM_DOMAIN env var)
        if (isPlatformHost(hostname)) {
            return next();
        }

        // It's a custom domain — look up the store
        try {
            const WaStoreModel = require('./models/WaStore');
            const WaProductModel = require('./models/WaProduct');
            const { warmCache } = require('./routes/imgProxy');

            // Normalize hostname: strip www. so that both "mydomain.in" and
            // "www.mydomain.in" resolve to the same store (store owner only
            // needs to register the root domain once).
            const lookupHostname = hostname.startsWith('www.') ? hostname.slice(4) : hostname;

            const store = await WaStoreModel.findOne({
                where: {
                    customDomain: [lookupHostname, `www.${lookupHostname}`],
                    isActive: true
                }
            });

            if (!store) {
                // Domain not mapped — fall through to SPA (will show "domain not recognized")
                return next();
            }


            // Serve SSR-optimized HTML — same as /store/:slug handler
            let html = fs.readFileSync(distIndex, 'utf8');

            // Determine LCP image URL
            const slides = Array.isArray(store.heroSlides) ? store.heroSlides : [];
            let lcpImageUrl = slides[0]?.imageUrl || store.coverImage || store.logo;

            // Run products query and LCP cache warming in parallel
            const [{ count: totalProducts, rows: products }] = await Promise.all([
                WaProductModel.findAndCountAll({
                    where: { storeId: store.id },
                    order: [['createdAt', 'DESC']],
                    limit: 24
                }),
                lcpImageUrl ? warmCache(lcpImageUrl, { width: 800, quality: 92, format: 'webp', fit: 'contain' }).catch(() => { }) : Promise.resolve()
            ]);

            const injections = [];
            if (lcpImageUrl) {
                const safeUrl = lcpImageUrl.replace(/&/g, "&amp;").replace(/"/g, "&quot;");
                injections.push(`<link rel="preload" as="image" href="${safeUrl}" fetchpriority="high">`);
                try {
                    const proxyOrigin = new URL(lcpImageUrl).origin;
                    injections.push(`<link rel="preconnect" href="${proxyOrigin}" crossorigin>`);
                    injections.push(`<link rel="dns-prefetch" href="${proxyOrigin}">`);
                } catch (e) { }
            }

            // OG / SEO meta tags — use custom domain as canonical
            const title = store.name ? `${store.name} | Shop Online` : 'Online Store';
            const desc = store.description || `Shop at ${store.name || 'our store'} — fast checkout via WhatsApp.`;
            const ogImg = store.logo || lcpImageUrl || '';

            injections.push(`<title>${title}</title>`);
            injections.push(`<meta name="description" content="${desc.replace(/"/g, '&quot;').substring(0, 160)}">`);
            injections.push(`<meta property="og:title" content="${title}">`);
            injections.push(`<meta property="og:description" content="${desc.replace(/"/g, '&quot;').substring(0, 200)}">`);
            if (ogImg) injections.push(`<meta property="og:image" content="${ogImg}">`);
            injections.push(`<meta property="og:type" content="website">`);
            injections.push(`<link rel="canonical" href="https://${hostname}${req.path}">`);
            injections.push(`<link rel="alternate" type="text/markdown" href="https://${hostname}/llms.txt" title="Agentic Site Summary">`);
            injections.push(`<link rel="help" type="text/markdown" href="https://${hostname}/llms.txt">`);

            // Structured Data for AI Agents & Search Crawlers
            injections.push(`<script type="application/ld+json">${JSON.stringify({
                '@context': 'https://schema.org',
                '@type': 'OnlineStore',
                name: store.name || 'Online Store',
                description: desc,
                url: `https://${hostname}`,
                currenciesAccepted: store.currency || 'USD',
                paymentAccepted: 'Cash, Credit Card, UPI, WhatsApp Checkout',
                priceRange: '$$',
                ...(store.whatsappNumber ? { telephone: store.whatsappNumber } : {}),
                ...(store.email ? { email: store.email } : {})
            }).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026')}</script>`);

            if (products && products.length > 0) {
                injections.push(`<script type="application/ld+json">${JSON.stringify({
                    '@context': 'https://schema.org',
                    '@type': 'ItemList',
                    name: `Products — ${store.name || 'Store'}`,
                    numberOfItems: products.length,
                    itemListElement: products.slice(0, 20).map((p, i) => ({
                        '@type': 'ListItem',
                        position: i + 1,
                        name: p.name,
                        url: `https://${hostname}/product/${p.slug || p.id}`
                    }))
                }).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026')}</script>`);
            }

            // Inject head tags (replacing the generic OneDash ones from index.html)
            html = withPageHeadTags(html, injections);

            // Embed initial store + products data to eliminate API call on first render
            const storeJson = store.toJSON();
            const productsJson = products.map(p => p.toJSON());
            const safeJson = JSON.stringify({ store: storeJson, products: productsJson, totalProducts })
                .replace(/</g, '\\u003c')
                .replace(/>/g, '\\u003e')
                .replace(/&/g, '\\u0026');

            html = html.replace(
                /<script type="module"/,
                `<script>window.__STORE_INITIAL_DATA__=${safeJson};</script>\n  <script type="module"`
            );

            res.set('Content-Type', 'text/html; charset=utf-8');
            res.set('Cache-Control', 'public, max-age=60, stale-while-revalidate=600');
            res.send(html);
        } catch (err) {
            console.error('[Custom Domain SSR] Error:', err.message);
            // Fallback to SPA — CustomDomainRouter in React will handle it
            next();
        }
    });

    // ── Platform Store SSR (/store/:slug) ─────────────────────────────────────────
    // Injects SEO meta, Schema.org OnlineStore & ItemList JSON-LD, and llms.txt discovery
    app.get('/store/:slug', async (req, res, next) => {
        try {
            const WaStoreModel = require('./models/WaStore');
            const WaProductModel = require('./models/WaProduct');
            const { slug } = req.params;

            const store = await WaStoreModel.findOne({
                where: { slug, isActive: true }
            });

            if (!store) return next();

            let html = fs.readFileSync(distIndex, 'utf8');
            const baseUrl = process.env.BASE_URL || `${req.protocol}://${req.get('host')}`;
            const storeUrl = `${baseUrl}/store/${store.slug}`;

            const [{ count: totalProducts, rows: products }] = await Promise.all([
                WaProductModel.findAndCountAll({
                    where: { storeId: store.id },
                    order: [['createdAt', 'DESC']],
                    limit: 24
                })
            ]);

            const title = store.name ? `${store.name} | Shop Online` : 'Online Store';
            const desc = store.description || `Shop at ${store.name || 'our store'} — fast checkout via WhatsApp.`;
            const ogImg = store.logo || store.coverImage || '';

            const injections = [
                `<title>${title}</title>`,
                `<meta name="description" content="${desc.replace(/"/g, '&quot;').substring(0, 160)}">`,
                `<meta property="og:title" content="${title}">`,
                `<meta property="og:description" content="${desc.replace(/"/g, '&quot;').substring(0, 200)}">`,
                ogImg ? `<meta property="og:image" content="${ogImg}">` : '',
                `<meta property="og:type" content="website">`,
                `<link rel="canonical" href="${storeUrl}">`,
                `<link rel="alternate" type="text/markdown" href="${storeUrl}/llms.txt" title="Agentic Site Summary">`,
                `<link rel="help" type="text/markdown" href="${storeUrl}/llms.txt">`,
                `<script type="application/ld+json">${JSON.stringify({
                    '@context': 'https://schema.org',
                    '@type': 'OnlineStore',
                    name: store.name || 'Online Store',
                    description: desc,
                    url: storeUrl,
                    currenciesAccepted: store.currency || 'USD',
                    paymentAccepted: 'Cash, Credit Card, UPI, WhatsApp Checkout',
                    priceRange: '$$',
                    ...(store.whatsappNumber ? { telephone: store.whatsappNumber } : {}),
                    ...(store.email ? { email: store.email } : {})
                }).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026')}</script>`,
            ];

            if (products && products.length > 0) {
                injections.push(`<script type="application/ld+json">${JSON.stringify({
                    '@context': 'https://schema.org',
                    '@type': 'ItemList',
                    name: `Products — ${store.name || 'Store'}`,
                    numberOfItems: products.length,
                    itemListElement: products.slice(0, 20).map((p, i) => ({
                        '@type': 'ListItem',
                        position: i + 1,
                        name: p.name,
                        url: `${storeUrl}/product/${p.slug || p.id}`
                    }))
                }).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026')}</script>`);
            }

            html = withPageHeadTags(html, injections);

            const storeJson = store.toJSON();
            const productsJson = products.map(p => p.toJSON());
            const safeJson = JSON.stringify({ store: storeJson, products: productsJson, totalProducts })
                .replace(/</g, '\\u003c')
                .replace(/>/g, '\\u003e')
                .replace(/&/g, '\\u0026');

            html = html.replace(
                /<script type="module"/,
                `<script>window.__STORE_INITIAL_DATA__=${safeJson};</script>\n  <script type="module"`
            );

            res.set('Content-Type', 'text/html; charset=utf-8');
            res.set('Cache-Control', 'public, max-age=60, stale-while-revalidate=600');
            res.send(html);
        } catch (err) {
            console.error('[/store/:slug SSR] Error:', err.message);
            next();
        }
    });

    // General SPA catch-all for all non-API routes (enables React Router)
    // Explicitly skip /api/ so backend routes are never swallowed by the SPA handler
    app.get(/.*/, (req, res) => {
        if (req.path.startsWith('/api/')) {
            return res.status(404).json({ error: `Route not found: ${req.method} ${req.path}` });
        }
        res.sendFile(distIndex);
    });
}


// Global Error Handler — always returns JSON, never raw HTML
// MUST be registered after all routes
app.use((err, req, res, next) => {
    console.error('[GLOBAL ERROR HANDLER]', err.message, err.stack);
    res.status(err.status || 500).json({ error: err.message || 'Internal Server Error' });
});

// Start Server
const PORT = process.env.PORT || 5000;

// ── One-time startup migration: backfill mediaType for legacy MediaFile rows ──
// Runs silently every boot; no-ops instantly if all rows are already classified.
async function backfillMediaTypes() {
    try {
        const MediaFile = require('./models/MediaFile');
        const { Op } = require('sequelize');

        function deriveMediaType(mimeType, url) {
            const mime = (mimeType || '').toLowerCase();
            const u = (url || '').toLowerCase();
            if (mime.startsWith('image/') || /\.(jpg|jpeg|png|webp|gif|svg|bmp|avif)(\?|$)/.test(u)) return 'image';
            if (mime.startsWith('video/') || /\.(mp4|webm|3gp|ogg|mov|avi)(\?|$)/.test(u)) return 'video';
            if (
                mime === 'application/pdf' || mime.startsWith('text/') ||
                mime.includes('document') || mime.includes('spreadsheet') ||
                /\.(pdf|csv|txt|docx|xlsx|md)(\?|$)/.test(u)
            ) return 'document';
            return 'other';
        }

        const rows = await MediaFile.findAll({
            where: { [Op.or]: [{ mediaType: null }, { mediaType: 'other' }] },
            attributes: ['id', 'mimeType', 'url', 'mediaType']
        });

        if (rows.length === 0) return; // already clean — skip silently

        let updated = 0;
        await Promise.all(rows.map(async (row) => {
            const derived = deriveMediaType(row.mimeType, row.url);
            if (derived !== row.mediaType) {
                await row.update({ mediaType: derived }).catch(() => { });
                updated++;
            }
        }));

        if (updated > 0) {
            console.log(`[MediaType Migration] Backfilled ${updated} record(s) with correct mediaType.`);
        }
    } catch (err) {
        // Non-fatal — don't block startup if migration fails
        console.error('[MediaType Migration] Backfill error (non-fatal):', err.message);
    }
}

const startServer = async () => {
    try {
        await createDbIfNotExists(); // Create DB if not exists
        await sequelize.authenticate();
        console.log('PostgreSQL connected.');

        require('./models/WaStoreCoupon'); // Ensure WaStoreCoupon is loaded before sync
        require('./models/MediaFile');     // Ensure MediaFile is loaded before sync
        require('./models/Call');          // WhatsApp voice calls

        // Ensure SYSTEM_ALERT is added to the enum for Postgres databases
        // since sequelize.sync({ alter: true }) often fails to update ENUMs dynamically
        try {
            await sequelize.query(`ALTER TYPE "enum_AdminNotifications_type" ADD VALUE IF NOT EXISTS 'SYSTEM_ALERT';`);
            console.log('Added SYSTEM_ALERT to AdminNotifications type enum.');
        } catch (e) {
            // Postgres < 12 doesn't support IF NOT EXISTS, or the type might be named differently
            // Ignore error if it already exists or if it's not a postgres dialect
            if (e.message && !e.message.includes('already exists') && !e.message.includes('syntax error')) {
                // For older postgres versions without IF NOT EXISTS:
                try {
                    await sequelize.query(`ALTER TYPE "enum_AdminNotifications_type" ADD VALUE 'SYSTEM_ALERT';`);
                    console.log('Added SYSTEM_ALERT to AdminNotifications type enum (legacy fallback).');
                } catch (err) { }
            }
        }

        // ── WaStore custom domain status migration ──────────────────────────────
        // MUST run BEFORE sequelize.sync() so that sync sees the columns already
        // exist and does NOT try to generate its own broken ENUM ALTER SQL.
        // Each statement has its own try-catch so errors (column/type already exists)
        // are silently ignored.
        try { await sequelize.query(`CREATE TYPE "enum_WaStores_domainStatus" AS ENUM('pending', 'verified', 'failed');`); } catch (e) { /* already exists — ignore */ }
        try { await sequelize.query(`ALTER TABLE "WaStores" ADD COLUMN "domainStatus" "enum_WaStores_domainStatus" DEFAULT NULL;`); } catch (e) { /* already exists — ignore */ }
        try { await sequelize.query(`ALTER TABLE "WaStores" ADD COLUMN "domainVerifiedAt" TIMESTAMP WITH TIME ZONE DEFAULT NULL;`); } catch (e) { /* already exists — ignore */ }
        try { await sequelize.query(`ALTER TABLE "WaStores" ADD COLUMN IF NOT EXISTS "subcategories" JSON DEFAULT '{}';`); } catch (e) { /* already exists — ignore */ }
        try { await sequelize.query(`ALTER TABLE "WaProducts" ADD COLUMN IF NOT EXISTS "subCategories" JSON DEFAULT '[]';`); } catch (e) { /* already exists — ignore */ }
        try { await sequelize.query(`ALTER TABLE "WaProducts" ADD COLUMN IF NOT EXISTS "isTrending" BOOLEAN DEFAULT false;`); } catch (e) { /* already exists — ignore */ }
        try { await sequelize.query(`ALTER TABLE "WaStores" ADD COLUMN IF NOT EXISTS "shoppableVideosAutoSlide" BOOLEAN DEFAULT false;`); } catch (e) { /* already exists — ignore */ }
        try { await sequelize.query(`ALTER TABLE "WaStores" ADD COLUMN IF NOT EXISTS "pincode" VARCHAR(255) DEFAULT NULL;`); } catch (e) { /* already exists — ignore */ }
        try { await sequelize.query(`ALTER TABLE "WaStores" ADD COLUMN IF NOT EXISTS "quotationConfig" JSON DEFAULT '{}';`); } catch (e) { /* already exists — ignore */ }

        // ── StoreItem enum & column type migration ──────────────────────────────
        // In PostgreSQL, StoreItems.itemType was initially created as an ENUM ('ai_tokens', 'messages', 'contacts', 'templates').
        // Add 'team_members' to the enum if type exists, and safely alter column to VARCHAR(50)
        // so it matches DataTypes.STRING(30) in StoreItem.js and never blocks any new top-up type.
        try {
            await sequelize.query(`ALTER TYPE "enum_StoreItems_itemType" ADD VALUE IF NOT EXISTS 'team_members';`);
        } catch (e) {
            if (e.message && !e.message.includes('already exists') && !e.message.includes('syntax error')) {
                try {
                    await sequelize.query(`ALTER TYPE "enum_StoreItems_itemType" ADD VALUE 'team_members';`);
                } catch (err) { /* ignore fallback */ }
            }
        }
        try { await sequelize.query(`ALTER TABLE "StoreItems" ALTER COLUMN "itemType" TYPE VARCHAR(50) USING "itemType"::text;`); } catch (e) { /* ignore if table not created yet */ }
        try { await sequelize.query(`ALTER TABLE "StoreItems" ADD COLUMN IF NOT EXISTS "validityMonths" INTEGER DEFAULT 12;`); } catch (e) { /* ignore */ }
        try { await sequelize.query(`ALTER TABLE "Users" ADD COLUMN IF NOT EXISTS "extraTopupTeamMembers" INTEGER DEFAULT 0;`); } catch (e) { /* ignore */ }
        try { await sequelize.query(`ALTER TABLE "Users" ADD COLUMN IF NOT EXISTS "teamMemberTopupExpiry" TIMESTAMP WITH TIME ZONE DEFAULT NULL;`); } catch (e) { /* ignore */ }

        // WhatsApp usage rows now record their WhatsApp account and number: the old unique index without
        // those columns would block a second account's rows, so drop it (sync adds the new one).
        try { await sequelize.query(`DROP INDEX IF EXISTS "wa_usage_dailies_user_id_date_pricing_category_pricing_type_cou";`); } catch (e) { /* ignore */ }

        await sequelize.sync({ alter: { drop: false } }); // Sync models — never drop constraints/columns
        console.log('Database synced.');

        // Run one-time mediaType backfill (fixes legacy records on production after deploy)
        await backfillMediaTypes();

        // Voice calling: make sure the add-on exists (inactive and free until a superadmin prices and
        // activates it; it can already be included in plans via Plan.includedAddons), then start
        // the ringing sweep (stage-2 fallback + no-answer timeout).
        try {
            const Addon = require('./models/Addon');
            await Addon.findOrCreate({
                where: { module_key: 'voice_calling' },
                defaults: {
                    name: 'Voice Calling',
                    slug: 'voice-calling',
                    shortDescription: 'Answer WhatsApp voice calls from your customers in the OneDash mobile app.',
                    description: 'Customers call your WhatsApp Business number and your team answers from the OneDash mobile app. Requires a messaging limit of 2,000 or more.',
                    features: ['Incoming WhatsApp calls in the mobile app', 'Rings the assigned team member first', 'Call history', 'Automatic missed-call message'],
                    price: 0,
                    currency: 'INR',
                    isActive: false,
                    isRecurring: true,
                    recurringInterval: 'month',
                    badge: 'New',
                },
            });
            // It used to be created with the model's old USD default; while it is still unpriced, move it to INR.
            await Addon.update({ currency: 'INR' }, { where: { module_key: 'voice_calling', currency: 'USD', price: 0 } });
            require('./services/CallService').startSweep();
        } catch (e) {
            console.error('[CALL] startup setup failed (calls unavailable until fixed):', e.message);
        }

        // Encrypt any access tokens still stored as plain text (only when TOKEN_ENCRYPTION_KEY is set).
        // Runs in the background and never blocks or crashes startup.
        require('./services/encryptStoredTokens').encryptStoredTokens()
            .catch((e) => console.error('[SECRETS] Token encryption on start failed:', e.message));

        // Initialize Scheduler
        const { initScheduler } = require('./utils/scheduler');
        initScheduler();

        server.listen(PORT, () => {
            console.log(`Server & WebSockets running on port ${PORT}`);
        });
    } catch (err) {
        console.error('Unable to start server:', err);
    }
};

startServer();

// Server restart: VcardEnquiry model UUID migration applied
// Trigger restart to clear in-memory SETUP_COMPLETE flag
