/**
 * Bluetick - Custom Domain Cloudflare Worker
 * ============================================
 * Architecture: Long-Term Custom Domain Solution
 *
 * HOW IT WORKS:
 * 1. A customer visits https://www.amardryfruits.in (the store owner's domain)
 * 2. DNS for amardryfruits.in is proxied through Cloudflare (orange cloud)
 * 3. This Worker intercepts the request BEFORE it reaches any server
 * 4. The Worker rewrites the Host header to api.bluetick.cloud (bypasses Coolify/Traefik host matching)
 * 5. The Worker adds X-Forwarded-Host: www.amardryfruits.in (so our Node.js app knows the real domain)
 * 6. Node.js reads X-Forwarded-Host, looks up the store, and serves SSR HTML
 *
 * SETUP INSTRUCTIONS:
 * -----------------------------------------------------------------
 * STEP 1 - Create the Worker
 *   1. Go to dash.cloudflare.com - Workers and Pages - Create Application - Create Worker
 *   2. Name it: "bluetick-custom-domain-router"
 *   3. Replace the default code with this file's contents
 *   4. Click Deploy
 *
 * STEP 2 - Add Environment Variables
 *   - Workers - Your Worker - Settings - Variables
 *   - BACKEND_URL       = https://onedash.cloud        (required — your platform's root URL)
 *   - EXTRA_BYPASS_DOMAINS = bluetick.cloud            (optional — comma-separated legacy/whitelabel
 *                                                        domains to also bypass. E.g. if you had a
 *                                                        previous domain or run a whitelabel tenant,
 *                                                        add their root domains here. All subdomains
 *                                                        of each listed domain are auto-bypassed.)
 *   - STAGING_API_URL   = https://staging-api.onedash.cloud (optional — API used for store SEO tags
 *                                                        on staging.<root>; this is the default)
 *
 * STEP 3 - Assign Custom Domains to the Worker
 *   Option A (Recommended - "Cloudflare for SaaS"):
 *     - Use Cloudflare for SaaS to let each store owner add their own domain
 *     - Free tier: up to 100 custom hostnames
 *     - Docs: https://developers.cloudflare.com/cloudflare-for-platforms/cloudflare-for-saas/
 *
 *   Option B (Manual - for testing):
 *     - Workers - Your Worker - Settings - Domains and Routes - Add Route
 *     - Route pattern: *.amardryfruits.in/* (customer's domain)
 *     - Zone: amardryfruits.in
 *
 * STEP 4 - For each customer domain:
 *   - Customer adds CNAME at their registrar: www to router.onedash.cloud (or your ROUTER_HOSTNAME)
 *   - Or with Cloudflare for SaaS: automated via API
 * -----------------------------------------------------------------
 */

// ─────────────────────────────────────────────────────────────────────────────
// STORE SEO (title / description / canonical / robots / Open Graph / JSON-LD / status)
// ─────────────────────────────────────────────────────────────────────────────
// The storefront is a static React app, so the HTML every crawler (Google, WhatsApp,
// Facebook link previews) receives carries the generic OneDash tags. This section swaps
// them for the right tags for that exact store page, worked out by the API
// (GET /api/wastore/public-seo — see server/utils/storeSeoMeta.js):
//   * product, category, policy and home pages each get their own title, canonical and JSON-LD
//   * unknown products / categories / stores are served with HTTP 404
//   * old product URLs (UUID, renamed product) and platform URLs of stores that have a verified
//     custom domain get a 301 to the current address
//   * account, verify and order-success pages get noindex
//
// Safe by design — it never makes a page worse than it was:
//   * only GET requests whose response is a 200 HTML page are touched
//   * any failure (API down, timeout, bad data) returns the original page
//   * answers are cached at the edge, so the API sees ~1 request / page / 5 minutes
//   * the store visual editor (?editor=true) is never touched
//   * kill switch: set the Worker variable SEO_REWRITE = off and redeploy
//   * optional Worker variable API_URL overrides the API base (default https://api.<root domain>)

const SEO_CACHE_TTL = 300;      // seconds a page's SEO answer is cached
const SEO_FETCH_TIMEOUT = 2500; // ms to wait for the API before serving the page untouched

const escHtml = (s) => String(s ?? '')
  .replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const clip = (s, n) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const safeJsonLd = (obj) => JSON.stringify(obj)
  .replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026');

// kind: 'domain' (custom domain) or 'slug' (platform /store/<slug>); path is inside the store.
// Returns the API's answer, or null when it can't be had (then the page is served as-is).
async function getPageSeo(kind, key, path, apiBase) {
  const cache = caches.default;
  const query = `${kind}=${encodeURIComponent(key.toLowerCase())}&path=${encodeURIComponent(path || '/')}`;
  // The API host is part of the key: staging and production can have a store with the same slug
  const cacheKey = new Request(`https://seo-cache.invalid/v3/${new URL(apiBase).host}?${query}`);

  try {
    const hit = await cache.match(cacheKey);
    if (hit) return await hit.json();
  } catch (e) { /* cache problems must never break the page */ }

  let res;
  try {
    res = await fetch(`${apiBase}/api/wastore/public-seo?${query}`, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(SEO_FETCH_TIMEOUT),
    });
  } catch (e) {
    return null; // API unreachable / slow → serve the page as-is, cache nothing
  }
  if (res.status !== 200 && res.status !== 404) return null; // 5xx etc. — don't cache failures

  let seo;
  try {
    seo = await res.json();
  } catch (e) {
    return null;
  }
  if (!seo || typeof seo !== 'object') return null;
  if (res.status === 404) seo.status = 404;

  try {
    await cache.put(cacheKey, new Response(JSON.stringify(seo), {
      headers: { 'Content-Type': 'application/json', 'Cache-Control': `public, max-age=${SEO_CACHE_TTL}` },
    }));
  } catch (e) { /* ignore */ }
  return seo;
}

// Replace the generic head tags of an HTML response with the page's own.
function applyPageSeo(response, seo, status) {
  const title = clip(seo.title, 150);
  const desc160 = clip(seo.description, 160);
  const desc200 = clip(seo.description, 200);
  const image = typeof seo.image === 'string' && /^https?:\/\//i.test(seo.image) ? seo.image : '';
  const canonical = typeof seo.canonical === 'string' && /^https?:\/\//i.test(seo.canonical) ? seo.canonical : '';
  const found = status === 200;
  const indexable = found && !/noindex/i.test(seo.robots || '');

  const tags = [
    title ? `<title>${escHtml(title)}</title>` : '',
    desc160 ? `<meta name="description" content="${escHtml(desc160)}">` : '',
    `<meta name="robots" content="${escHtml(seo.robots || (indexable ? 'index, follow' : 'noindex, follow'))}">`,
    indexable && canonical ? `<link rel="canonical" href="${escHtml(canonical)}">` : '',
  ];
  // Link previews (WhatsApp, Facebook, X) on every page that exists, listed on Google or not:
  // "noindex" keeps a store out of search, it must not take away the preview of a shared link
  if (found) {
    const pm = seo.productMeta || {};
    tags.push(
      `<meta property="og:type" content="${escHtml(seo.ogType === 'product' ? 'product' : 'website')}">`,
      seo.siteName ? `<meta property="og:site_name" content="${escHtml(clip(seo.siteName, 120))}">` : '',
      `<meta property="og:title" content="${escHtml(title)}">`,
      desc200 ? `<meta property="og:description" content="${escHtml(desc200)}">` : '',
      canonical ? `<meta property="og:url" content="${escHtml(canonical)}">` : '',
      image ? `<meta property="og:image" content="${escHtml(image)}">` : '',
      pm.price ? `<meta property="product:price:amount" content="${escHtml(pm.price)}">` : '',
      pm.price && pm.currency ? `<meta property="product:price:currency" content="${escHtml(pm.currency)}">` : '',
      pm.availability ? `<meta property="product:availability" content="${escHtml(pm.availability)}">` : '',
      `<meta name="twitter:card" content="${image ? 'summary_large_image' : 'summary'}">`,
      `<meta name="twitter:title" content="${escHtml(title)}">`,
      desc200 ? `<meta name="twitter:description" content="${escHtml(desc200)}">` : '',
      image ? `<meta name="twitter:image" content="${escHtml(image)}">` : '',
    );
  }
  // Structured data is for search engines only
  if (indexable) {
    tags.push(
      ...(Array.isArray(seo.jsonLd) ? seo.jsonLd : [])
        .filter(b => b && typeof b === 'object')
        .map(b => `<script type="application/ld+json">${safeJsonLd(b)}</script>`),
    );
  }
  const html = tags.filter(Boolean).join('\n  ');

  const drop = { element(el) { el.remove(); } };

  return new HTMLRewriter()
    // remove the generic OneDash tags baked into index.html …
    .on('head > title', drop)
    .on('meta[name="description"]', drop)
    .on('meta[name="robots"]', drop)
    .on('link[rel="canonical"]', drop)
    .on('meta[property^="og:"]', drop)
    .on('meta[property^="product:"]', drop)
    .on('meta[name^="twitter:"]', drop)
    .on('link[type="text/markdown"]', drop)
    .on('script[type="application/ld+json"]', drop)
    // … and put the page's own right before </head>
    .on('head', { element(el) { el.onEndTag(end => end.before(html, { html: true })); } })
    .transform(response);
}

// Returns the response with store SEO applied, or the untouched response when not applicable.
async function withStoreSeo(response, request, env, kind, key, apiBase, path) {
  try {
    if (env.SEO_REWRITE === 'off') return response;
    const url = new URL(request.url);
    if (url.searchParams.get('editor') === 'true') return response; // store visual editor iframe
    // HEAD gets the same status and redirects as GET (crawlers and uptime checkers use it)
    const isHead = request.method === 'HEAD';
    if ((request.method !== 'GET' && !isHead) || response.status !== 200) return response;
    const type = response.headers.get('Content-Type') || '';
    if (!type.toLowerCase().includes('text/html')) return response;

    const seo = await getPageSeo(kind, key, path, apiBase);
    if (!seo) return response;

    if (typeof seo.redirect === 'string' && /^https?:\/\//i.test(seo.redirect)) {
      return new Response(null, {
        status: 301,
        headers: { Location: seo.redirect + url.search, 'Cache-Control': 'public, max-age=300' },
      });
    }

    const status = seo.status === 404 ? 404 : 200;
    if (isHead) {
      if (status === 200) return response;
      const headHeaders = new Headers(response.headers);
      headHeaders.delete('Content-Length');
      headHeaders.set('Cache-Control', 'no-cache');
      return new Response(null, { status: 404, statusText: 'Not Found', headers: headHeaders });
    }
    const rewritten = applyPageSeo(response, seo, status);
    const headers = new Headers(rewritten.headers);
    headers.delete('Content-Length'); // body size changes
    if (status === 404) headers.set('Cache-Control', 'no-cache');
    return new Response(rewritten.body, { status, statusText: status === 404 ? 'Not Found' : rewritten.statusText, headers });
  } catch (e) {
    return response;
  }
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const originalHost = url.hostname; // e.g., "www.amardryfruits.in"

    // Target Backend — set via Worker env var BACKEND_URL (e.g. https://onedash.cloud)
    // This is the primary domain config. All bypass rules are derived from it.
    const backendUrl = env.BACKEND_URL || 'https://onedash.cloud';
    const backendHostname = new URL(backendUrl).hostname; // e.g. "onedash.cloud"

    // Extract root domain from backendHostname (handles subdomains like "www.onedash.cloud")
    // e.g. "onedash.cloud" → "onedash.cloud" | "www.onedash.cloud" → "onedash.cloud"
    const backendParts = backendHostname.split('.');
    const primaryRootDomain = backendParts.length > 2
      ? backendParts.slice(-2).join('.')
      : backendHostname; // e.g. "onedash.cloud"

    // Build the full list of platform root domains to bypass.
    // EXTRA_BYPASS_DOMAINS = comma-separated legacy/whitelabel domains (e.g. "bluetick.cloud,client.com")
    // All subdomains of each listed domain are auto-bypassed — no code changes needed.
    const extraDomains = (env.EXTRA_BYPASS_DOMAINS || '')
      .split(',')
      .map(d => d.trim().toLowerCase())
      .filter(Boolean);
    const bypassDomains = [primaryRootDomain, ...extraDomains]; // ["onedash.cloud", "bluetick.cloud"]

    // BYPASS: If this request is for any platform domain (primary or legacy/whitelabel),
    // pass it through untouched — avoids infinite proxy loops (Error 522 / 1000).
    const isOwnDomain = bypassDomains.some(
      domain => originalHost === domain || originalHost.endsWith(`.${domain}`)
    );
    // API used to look up a store's name/description/logo for SEO tags.
    // Staging (staging.<root>) has its own database, so its stores must be looked up on the staging
    // API: asking production made every staging store page a 404 ("Store not found").
    const isStagingHost = originalHost === `staging.${primaryRootDomain}`;
    const apiBase = (isStagingHost
      ? (env.STAGING_API_URL || `https://staging-api.${primaryRootDomain}`)
      : (env.API_URL || `https://api.${primaryRootDomain}`)
    ).replace(/\/$/, '');

    if (isOwnDomain) {
      const passthrough = await fetch(request);
      // Platform store pages (onedash.cloud/store/<slug>) get the store's own SEO tags.
      // Only reached when a Worker route covers that path; every other platform page is untouched.
      const storeMatch = url.pathname.match(/^\/store\/([A-Za-z0-9_-]+)(\/.*)?$/);
      if (storeMatch && !/\/llms\.txt$/.test(url.pathname)) {
        return withStoreSeo(
          passthrough, request, env, 'slug', storeMatch[1].toLowerCase(), apiBase,
          storeMatch[2] || '/'
        );
      }
      return passthrough;
    }

    // robots.txt, sitemap.xml and llms.txt for a merchant domain are generated per store by the API
    // (the static frontend would otherwise answer with the platform's own files)
    if (request.method === 'GET' && /^\/(robots\.txt|sitemap\.xml|llms\.txt)$/.test(url.pathname)) {
      try {
        return await fetch(`${apiBase}${url.pathname}`, {
          // X-Store-Host: proxies in front of the API may overwrite X-Forwarded-Host
          headers: { 'X-Store-Host': originalHost, 'X-Forwarded-Host': originalHost, 'X-Forwarded-Proto': 'https' },
          signal: AbortSignal.timeout(10000),
        });
      } catch (e) { /* fall through to the normal proxy */ }
    }

    // Rewrite the target URL
    url.hostname = backendHostname;
    url.port = '';
    url.protocol = 'https:';

    // Build the forwarded request with corrected headers
    const newHeaders = new Headers(request.headers);
    newHeaders.set('Host', backendHostname);
    newHeaders.set('X-Forwarded-Host', originalHost);
    newHeaders.set('X-Real-IP', request.headers.get('CF-Connecting-IP') || '');
    newHeaders.set('X-Forwarded-For', request.headers.get('CF-Connecting-IP') || '');
    newHeaders.set('X-Forwarded-Proto', 'https');

    const proxyRequest = new Request(url.toString(), {
      method: request.method,
      headers: newHeaders,
      body: request.method !== 'GET' && request.method !== 'HEAD' ? request.body : null,
      redirect: 'follow',
    });

    try {
      const response = await fetch(proxyRequest);

      // Fix response headers
      const responseHeaders = new Headers(response.headers);

      // Rewrite any Location redirect headers back to the customer's domain
      const location = responseHeaders.get('Location');
      if (location && location.includes(backendHostname)) {
        responseHeaders.set('Location', location.replace(backendHostname, originalHost));
      }

      const proxied = new Response(response.body, {
        status: response.status,
        statusText: response.statusText,
        headers: responseHeaders,
      });

      // Custom-domain store pages: swap the generic OneDash tags for the store's own
      return await withStoreSeo(
        proxied, request, env, 'domain', originalHost, apiBase, url.pathname
      );
    } catch (error) {
      return new Response(
        '<!DOCTYPE html><html><head><title>Temporarily Unavailable</title><style>body{font-family:system-ui,sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;background:#f8fafc}.card{background:white;padding:2rem 2.5rem;border-radius:1rem;box-shadow:0 4px 24px rgba(0,0,0,.08);text-align:center;max-width:420px}h1{color:#1e293b;font-size:1.5rem;margin:0 0 .5rem}p{color:#64748b;font-size:.95rem;margin:0}</style></head><body><div class="card"><h1>Store Temporarily Unavailable</h1><p>We are having trouble reaching this store. Please try again in a few minutes.</p></div></body></html>',
        { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
      );
    }
  },
};
