// Product URL segment: the custom slug, or "<name>--<first 8 hex of id>".
// Must match slugifyProduct() in server/utils/storeSeoMeta.js — the sitemap, canonical tags and
// the Cloudflare Worker's redirects all use the server copy.
export function slugifyProduct(product) {
    if (!product) return '';
    if (product.slug) return product.slug;
    const nameSlug = (product.name || '')
        .toLowerCase()
        .trim()
        .replace(/[^\w\s-]/g, '')
        .replace(/[\s_]+/g, '-')
        .replace(/-+/g, '-')
        .slice(0, 60);
    const shortId = product.id ? String(product.id).replace(/-/g, '').slice(0, 8) : '';
    return shortId ? `${nameSlug}--${shortId}` : nameSlug;
}
