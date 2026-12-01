/**
 * The variation a shopper picked for one order line, e.g. "Size: M, Color: Red".
 * Orders store it as `selectedVariants` ({ optionName: value }); older carts used
 * `selectedOptions`. Returns '' when the line has no variation.
 */
export function formatItemVariants(item, separator = ', ') {
    const sel = item?.selectedVariants || item?.selectedOptions;
    if (!sel || typeof sel !== 'object' || Array.isArray(sel)) return '';
    return Object.entries(sel)
        .filter(([, v]) => v !== null && v !== undefined && String(v).trim() !== '')
        .map(([k, v]) => `${k}: ${v}`)
        .join(separator);
}

/** Compact form for tight spaces such as shipping labels: "M / Red". */
export function formatItemVariantValues(item, separator = ' / ') {
    const sel = item?.selectedVariants || item?.selectedOptions;
    if (!sel || typeof sel !== 'object' || Array.isArray(sel)) return '';
    return Object.values(sel)
        .filter(v => v !== null && v !== undefined && String(v).trim() !== '')
        .join(separator);
}
