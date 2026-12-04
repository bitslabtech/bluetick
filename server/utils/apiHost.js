// The API's own host (api.onedash.cloud, staging-api.onedash.cloud, …), as opposed to the website
// and merchant domains, which reach the API with their own host in X-Store-Host / X-Forwarded-Host.
// Only "api." / "<name>-api." hosts on the platform's own domains count, so a merchant domain such
// as api.mystore.in is never mistaken for it.
const clean = (d) => String(d || '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/[/:].*$/, '');
const PLATFORM_DOMAINS = [
    process.env.PLATFORM_DOMAIN,
    ...(process.env.EXTRA_PLATFORM_DOMAINS || '').split(','),
    'onedash.cloud',
    'bluetick.cloud',
].map(clean).filter(Boolean);

/** The host a request is for: the merchant/website host when forwarded, else the Host header. */
function requestHost(req) {
    return clean(String(req.headers['x-store-host'] || req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0]);
}

function isApiHost(host) {
    const m = clean(host).match(/^(?:[a-z0-9-]+-)?api\.(.+)$/);
    return !!m && PLATFORM_DOMAINS.includes(m[1]);
}

module.exports = { isApiHost, requestHost };
