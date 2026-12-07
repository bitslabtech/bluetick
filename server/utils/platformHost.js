/**
 * One answer to "is this our own domain?" (#52), used by CORS, sockets, store pages, robots,
 * sitemap and llms.txt. Matches are exact or a true subdomain, never a substring, so a
 * lookalike such as "onedash.cloud.attacker.com" or "myrailway.application.in" is not trusted.
 */
const clean = (d) => String(d || '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/[/:].*$/, '');
const list = (v) => String(v || '').split(',').map((s) => s.trim()).filter(Boolean);
const under = (host, domain) => host === domain || host.endsWith(`.${domain}`);

// Hosting and tunnel domains: never a merchant's own domain.
const HOSTING_DOMAINS = [
    'sslip.io', 'nip.io', 'traefik.me', 'ngrok.io', 'ngrok-free.app',
    'railway.app', 'onrender.com', 'vercel.app', 'netlify.app', 'workers.dev',
];

// Read env on each call so tests and late-loaded config are honoured.
const platformDomains = () => [
    process.env.PLATFORM_DOMAIN,
    ...list(process.env.EXTRA_PLATFORM_DOMAINS),
    'onedash.cloud',
    'bluetick.cloud',
].map(clean).filter(Boolean);

const isPlatformDomain = (host) => platformDomains().some((d) => under(host, d));

/** Is this request host the platform itself (as opposed to a merchant's custom domain)? */
function isPlatformHost(hostname) {
    if (!hostname) return true;
    const h = clean(hostname);
    return h === 'localhost'
        || /^(\d{1,3}\.){3}\d{1,3}$/.test(h)
        || HOSTING_DOMAINS.some((d) => under(h, d))
        || isPlatformDomain(h);
}

/** May this browser origin call the API / open a socket? Stricter: no raw IPs or hosting domains. */
function isPlatformOrigin(origin) {
    if (!origin) return true; // server-to-server
    let h;
    try { h = new URL(origin).hostname.toLowerCase(); } catch { return false; }
    const lower = origin.toLowerCase();
    return h === 'localhost' || h === '127.0.0.1'
        || lower === String(process.env.FRONTEND_URL || '').toLowerCase()
        || list(process.env.EXTRA_CORS_ORIGINS).some((o) => o.toLowerCase() === lower)
        || isPlatformDomain(h);
}

module.exports = { isPlatformHost, isPlatformOrigin, platformDomains, clean };
