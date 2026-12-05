// Category names in store URLs and saved links, resolved to the category's current name.
//
// Stores converted to category ids get store.categoryTree from the server (ids, names, slugs),
// and the server already sends product and store category names from those ids. A link can
// still spell a category differently: old menu links, "honey" for "Honey", the slug, or a name
// from before a rename. These helpers find the category the same way the server does (exact
// name, then letter case and spaces, then slug, then an earlier name). Stores without
// categoryTree keep their names exactly as typed.
//
// A converted store's category page is /category/<slug>: the slug stays when the category is
// renamed, so links and search results keep working. Other stores use /category/<name>.

const keyOf = (s) => String(s || '').trim().replace(/\s+/g, ' ').toLowerCase();

const findIn = (nodes, param) => {
    if (!Array.isArray(nodes) || typeof param !== 'string' || !param.trim()) return null;
    const k = keyOf(param);
    return nodes.find((n) => n.name === param)
        || nodes.find((n) => keyOf(n.name) === k)
        || nodes.find((n) => n.slug && (n.slug === param || n.slug === param.trim().toLowerCase()))
        || nodes.find((n) => Array.isArray(n.aliases) && n.aliases.some((a) => keyOf(a) === k))
        || null;
};

/** The category's current name for a name or slug from a URL; unchanged if not found or not converted. */
export function resolveCategoryName(store, param) {
    return findIn(store?.categoryTree, param)?.name || param;
}

/** The subcategory's current name under a category; unchanged if not found or not converted. */
export function resolveSubcategoryName(store, categoryName, sub) {
    if (!sub) return sub;
    const parent = findIn(store?.categoryTree, categoryName);
    return findIn(parent?.children, sub)?.name || sub;
}

/** The category's slug in a converted store (its URL part), or null. */
export function categorySlug(store, name) {
    return findIn(store?.categoryTree, name)?.slug || null;
}

/** Path of a category page inside the store, for getStoreRoute(): /category/<slug or name>[?sub=<name>]. */
export function categoryPath(store, name, sub = '') {
    const part = categorySlug(store, name) || name;
    return `/category/${encodeURIComponent(part)}${sub ? `?sub=${encodeURIComponent(sub)}` : ''}`;
}
