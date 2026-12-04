// The platform's own public address (e.g. https://onedash.cloud), used for links that must
// point back to the platform from stores, forms and cards on other domains.
// Same order as the sitemap: Superadmin canonical URL, then PLATFORM_DOMAIN, then FRONTEND_URL.
const isLocal = (url) => /localhost|127\.0\.0\.1/.test(url);
const withScheme = (url) => (url.startsWith('http') ? url : `https://${url}`).replace(/\/+$/, '');

async function platformUrl() {
    try {
        const LandingPage = require('../models/LandingPage');
        const landing = await LandingPage.findOne({ attributes: ['seo'] });
        const canonical = landing?.seo?.canonicalUrl?.trim();
        if (canonical && !isLocal(canonical)) return withScheme(canonical);
    } catch (_) { /* fall through to env */ }

    const domain = process.env.PLATFORM_DOMAIN?.trim();
    if (domain && !isLocal(domain)) return withScheme(domain.replace(/^https?:\/\//, ''));

    const frontend = process.env.FRONTEND_URL?.trim();
    if (frontend && !isLocal(frontend)) return withScheme(frontend);

    return '';
}

module.exports = { platformUrl };
