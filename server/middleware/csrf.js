const crypto = require('crypto');

/**
 * Lightweight Double-Submit Cookie CSRF Middleware
 * 
 * 1. GET requests generate a CSRF token (if not present) and set it in a cookie.
 * 2. POST/PUT/PATCH/DELETE requests verify that the token from the header matches the cookie.
 */

const CSRF_COOKIE_NAME = 'csrf-token';
const CSRF_HEADER_NAME = 'x-csrf-token';

function generateToken() {
    return crypto.randomBytes(32).toString('hex');
}

function csrfProtection(req, res, next) {
    // 1. Ensure token exists in cookie
    let token = req.cookies[CSRF_COOKIE_NAME];
    
    if (!token) {
        token = generateToken();
        res.cookie(CSRF_COOKIE_NAME, token, {
            httpOnly: false, // Must be readable by frontend JS (if same-origin)
            secure: process.env.NODE_ENV === 'production',
            sameSite: 'lax',
            maxAge: 24 * 60 * 60 * 1000 // 1 day
        });
    }

    // Always expose token in headers so cross-origin frontends can read it
    res.setHeader(CSRF_HEADER_NAME, token);

    // 2. Allow non-mutating requests and excluded paths to pass through
    const excludedPaths = [
        '/api/webhooks',
        '/api/webhook',
        // Meta Ads webhook — Meta POSTs here with no cookie/CSRF token; it is
        // authenticated by its X-Hub-Signature-256 HMAC instead (see meta-ads-webhook.js).
        // NOTE: the mount path is '/api/meta-ads-webhook' (hyphen, singular). The previous
        // entry '/api/meta-ads/webhooks' matched no route, so Meta's POSTs were 403'd by CSRF.
        '/api/meta-ads-webhook',
        '/api/v1',
        // Pre-login auth endpoints only — no session exists yet, so there is nothing
        // for CSRF to protect, and a brand-new browser may not yet hold a CSRF token.
        // Authenticated auth mutations (/password, /profile, /billing-profile, DELETE
        // /me, /logout) are deliberately NOT exempt: they change account state and the
        // web client already sends the x-csrf-token header on every mutating request.
        '/api/auth/login',
        '/api/auth/register',
        '/api/auth/send-otp',
        '/api/auth/verify-otp',
        '/api/auth/forgot-password-otp',
        '/api/auth/reset-password-otp',
        '/api/auth/mobile-login',
        '/api/auth/mobile-refresh',
        '/api/vcards/public',
        // Crash reports from the web and the mobile app (public, may come before login)
        '/api/admin-notifications/public',
        // ── Public storefront endpoints ─────────────────────────────────────────
        // These are called from customer custom domains (e.g. www.amardryfruits.in)
        // where the browser cannot read the api.bluetick.cloud CSRF cookie.
        // CSRF protection has no benefit here — these are already public, unauthenticated
        // routes protected by rate limiting and input validation.
        '/api/wastore/orders',
        '/api/wastore/public',
        '/api/wastore/verify-payment',
        '/api/store-customer',
        // ── Sitemap generation (protected by [auth, admin]) ─────────────────────
        '/sitemap.xml',
    ];
    const isExcluded = excludedPaths.some(p => req.path.startsWith(p));

    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method) || isExcluded) {
        return next();
    }

    // 2b. Bearer-token (mobile / API) requests are exempt from CSRF.
    // CSRF protects against a browser silently attaching the user's ambient cookie to a
    // forged cross-site request. A Bearer token is NOT sent automatically by the browser —
    // the client must set the Authorization header explicitly, and cross-site attackers
    // cannot set custom headers without a CORS preflight they do not control. These
    // requests therefore carry no CSRF risk. The OneDash mobile app authenticates this way.
    //
    // Important: only exempt a genuine Bearer (mobile/API) client — one with NO auth
    // cookie. A browser that holds the bt_token cookie is authenticated by that cookie
    // regardless of any Authorization header, so letting a stray "Bearer" header skip
    // CSRF would be a bypass. Such requests must still pass the token check.
    const authHeader = req.headers['authorization'] || '';
    const hasCookieAuth = !!req.cookies?.bt_token;
    if (authHeader.startsWith('Bearer ') && !hasCookieAuth) {
        return next();
    }

    // 3. For mutating requests, verify header matches cookie
    const headerToken = req.headers[CSRF_HEADER_NAME] || req.headers[CSRF_HEADER_NAME.toLowerCase()];

    if (!headerToken || headerToken !== token) {
        return res.status(403).json({ error: 'CSRF token missing or invalid. Please refresh the page and try again.' });
    }

    next();
}

module.exports = csrfProtection;
