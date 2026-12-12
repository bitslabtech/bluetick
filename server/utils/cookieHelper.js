/**
 * cookieHelper.js — Centralized HttpOnly cookie management for auth tokens.
 *
 * All token lifecycle (set, clear) is handled here.  
 * Cookies are HttpOnly + Secure (production) + SameSite=Lax.
 * JavaScript on the client CANNOT read these cookies — eliminating XSS token theft.
 */

const jwt = require('jsonwebtoken');

const isProduction = process.env.NODE_ENV === 'production';

// Fallback lifetime if a token has no decodable expiry (should not happen for our tokens).
const DEFAULT_MAX_AGE = 7 * 24 * 60 * 60 * 1000; // 7d

const COOKIE_OPTIONS = {
    httpOnly: true,                    // JS cannot read
    secure: isProduction,              // HTTPS only in prod
    // SameSite=Lax: cookies are sent for same-site requests and top-level navigation,
    // but NOT for cross-site AJAX. This prevents CSRF from custom store domains.
    // Works because app.onedash.cloud and api.onedash.cloud share the same registered
    // domain (onedash.cloud), so they are treated as same-site by browsers.
    sameSite: 'lax',
    path: '/'
    // NOTE: no fixed maxAge here — it is derived per token from the JWT's own expiry
    // (see cookieMaxAgeFor) so the cookie lives exactly as long as the token it carries.
};

/**
 * (#39) Derive the cookie's maxAge from the token's own `exp` claim, so the cookie never expires
 * before (or long after) the JWT inside it. Previously the cookie was hard-coded to 24h while the
 * user token lasted 7 days, which logged users out daily. Admin tokens (2h) now get a 2h cookie,
 * regular users (7d) get a 7d cookie, automatically.
 */
function cookieMaxAgeFor(token) {
    try {
        const decoded = jwt.decode(token); // our own freshly-signed token; no verification needed here
        if (decoded && decoded.exp) {
            const ms = decoded.exp * 1000 - Date.now();
            if (ms > 0) return ms;
        }
    } catch (_) { /* fall through to default */ }
    return DEFAULT_MAX_AGE;
}

/**
 * Set the primary auth cookie (and optionally the admin backup cookie for impersonation).
 */
function setAuthCookies(res, token, adminToken = null) {
    res.cookie('bt_token', token, { ...COOKIE_OPTIONS, maxAge: cookieMaxAgeFor(token) });
    if (adminToken) {
        res.cookie('bt_admin_token', adminToken, { ...COOKIE_OPTIONS, maxAge: cookieMaxAgeFor(adminToken) });
    }
}

/**
 * Clear all auth cookies (used on logout and session termination).
 */
function clearAuthCookies(res) {
    res.clearCookie('bt_token', { path: '/' });
    res.clearCookie('bt_admin_token', { path: '/' });
}

module.exports = { setAuthCookies, clearAuthCookies, COOKIE_OPTIONS };
