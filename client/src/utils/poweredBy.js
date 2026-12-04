/**
 * The "Made by" / "Powered by" link on stores, forms and cards. It points to the platform's own
 * site (platformUrl from /api/settings/public), not to "/", which on a store's custom domain is
 * the store itself. Store pages skip /api/settings/public, so they fall back to the build's
 * VITE_PLATFORM_DOMAIN. UTM tags show these visits in analytics.
 */
const envDomain = (import.meta.env.VITE_PLATFORM_DOMAIN || '').replace(/^https?:\/\//, '').split('/')[0];

export function poweredByHref(publicSettings, source, campaign = '') {
    const base = (publicSettings?.platformUrl || (envDomain ? `https://${envDomain}` : '')).replace(/\/+$/, '');
    if (!base) return null;
    const params = new URLSearchParams({ utm_source: source, utm_medium: 'powered_by' });
    if (campaign) params.set('utm_campaign', campaign);
    return `${base}/?${params}`;
}
