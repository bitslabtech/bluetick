// The one Meta Graph API version for the whole app: every server call (WhatsApp, templates, media, calls,
// usage/pricing analytics, ads, pixel) and, through GET /api/settings/public, the browser's Facebook SDK
// (Embedded Signup) and login dialog. Set META_GRAPH_API_VERSION in the server .env to change it.
// Meta keeps each version for about two years and silently moves calls on retired versions to the next
// oldest one, so upgrade on purpose: read Meta's changelog, then test signup, sending, templates and usage.
const DEFAULT_VERSION = 'v25.0';
const fromEnv = (process.env.META_GRAPH_API_VERSION || '').trim();
const valid = /^v\d+\.\d+$/.test(fromEnv);
if (fromEnv && !valid) {
    console.warn(`[META] META_GRAPH_API_VERSION="${fromEnv}" is not like "v25.0"; using ${DEFAULT_VERSION}.`);
}
const GRAPH_VERSION = valid ? fromEnv : DEFAULT_VERSION;
const GRAPH_URL = `https://graph.facebook.com/${GRAPH_VERSION}`;

module.exports = { GRAPH_VERSION, GRAPH_URL, DEFAULT_VERSION };
