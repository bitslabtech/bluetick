// Splash screen shown while the dashboard or the public landing page opens.
// Set by the Superadmin in Landing Page → Splash Screen; kept in LandingPages.splashScreen (JSON, NULL = defaults).
//
// clean() is used both when saving (so only known keys and safe values are stored) and when reading
// (so old or missing values always come back complete). Unknown keys are dropped.

const ANIMATIONS = ['fly-reveal', 'circle-reveal', 'slide-up', 'curtain', 'iris-close', 'diagonal-wipe', 'blinds'];
// 'spin' and 'bounce' were removed 2026-12-18; a saved one falls back to the default ('pulse')
const LOGO_EFFECTS = ['none', 'pulse', 'glow', 'shimmer', 'ripple', 'fill', 'spinner'];
const BACKGROUNDS = ['solid', 'radial', 'gradient'];
const SPEEDS = ['slow', 'normal', 'fast'];
const FREQUENCIES = ['session', 'always'];

const DEFAULTS = Object.freeze({
    enabled: false,
    showOnDashboard: true,
    showOnLanding: false,
    frequency: 'session',          // once per browser tab session, or on every full page load
    logoUrl: '',                   // blank = the platform logo from Branding
    logoSize: 72,                  // px, height of the logo
    text: '',                      // optional line under the logo (blank = none)
    textColor: '#ffffff',
    backgroundType: 'radial',
    backgroundColor: '#1a0b12',
    backgroundColor2: '#5b1630',   // glow / gradient end colour
    logoEffect: 'pulse',
    animation: 'fly-reveal',
    speed: 'normal',
    duration: 1.2,                 // seconds the logo stays before the exit animation (0.3–5)
    showProgress: false,           // thin progress bar at the bottom
});

const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;

const pick = (value, list, fallback) => (list.includes(value) ? value : fallback);
const color = (value, fallback) => (typeof value === 'string' && HEX.test(value.trim()) ? value.trim() : fallback);
const bool = (value, fallback) => (typeof value === 'boolean' ? value : fallback);
const num = (value, min, max, fallback) => {
    const n = Number(value);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(max, Math.max(min, n));
};
// Uploaded files (/uploads/...) or http(s) links only — never javascript: or data: URLs.
const url = (value) => {
    const s = typeof value === 'string' ? value.trim().slice(0, 1000) : '';
    if (!s) return '';
    return /^(https?:\/\/|\/uploads\/)/i.test(s) ? s : '';
};

function clean(input) {
    const src = input && typeof input === 'object' && !Array.isArray(input) ? input : {};
    const d = DEFAULTS;
    return {
        enabled: bool(src.enabled, d.enabled),
        showOnDashboard: bool(src.showOnDashboard, d.showOnDashboard),
        showOnLanding: bool(src.showOnLanding, d.showOnLanding),
        frequency: pick(src.frequency, FREQUENCIES, d.frequency),
        logoUrl: url(src.logoUrl),
        logoSize: Math.round(num(src.logoSize, 24, 240, d.logoSize)),
        text: typeof src.text === 'string' ? src.text.trim().slice(0, 80) : d.text,
        textColor: color(src.textColor, d.textColor),
        backgroundType: pick(src.backgroundType, BACKGROUNDS, d.backgroundType),
        backgroundColor: color(src.backgroundColor, d.backgroundColor),
        backgroundColor2: color(src.backgroundColor2, d.backgroundColor2),
        logoEffect: pick(src.logoEffect, LOGO_EFFECTS, d.logoEffect),
        animation: pick(src.animation, ANIMATIONS, d.animation),
        speed: pick(src.speed, SPEEDS, d.speed),
        duration: Math.round(num(src.duration, 0.3, 5, d.duration) * 10) / 10,
        showProgress: bool(src.showProgress, d.showProgress),
    };
}

// True only for files uploaded through POST /api/landing/upload-splash (stored under .../splash/<file>).
// Used before deleting a replaced logo, so the Branding logo or any other file is never removed.
function isSplashUpload(url) {
    if (typeof url !== 'string' || !url) return false;
    const pathPart = url.split(/[?#]/)[0];
    return /\/splash\/[^/]+$/.test(pathPart) && !pathPart.includes('..');
}

module.exports = { clean, isSplashUpload, DEFAULTS, ANIMATIONS, LOGO_EFFECTS, BACKGROUNDS, SPEEDS, FREQUENCIES };
