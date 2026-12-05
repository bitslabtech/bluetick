// Category names in store URLs and saved links, resolved to the category's current name.
//
// Stores converted to category ids get store.categoryTree from the server (ids, names, slugs),
// and the server already sends product and store category names from those ids. A link can
// still spell a category differently: old menu links, "honey" for "Honey", or the slug. These
// helpers find the category the same way the server does (exact name, then letter case and
// spaces, then slug). Stores without categoryTree keep their names exactly as typed.

const keyOf = (s) => String(s || '').trim().replace(/\s+/g, ' ').toLowerCase();

const findIn = (nodes, param) => {
    if (!Array.isArray(nodes) || typeof param !== 'string' || !param.trim()) return null;
    const k = keyOf(param);
    return nodes.find((n) => n.name === param)
        || nodes.find((n) => keyOf(n.name) === k)
        || nodes.find((n) => n.slug && (n.slug === param || n.slug === param.trim().toLowerCase()))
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
