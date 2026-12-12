/**
 * Store product import: column names and prices.
 *
 * Column names are matched case-insensitively with spaces and punctuation ignored, so the
 * template's "salePrice" and the export's "Sale Price" are the same column. The export writes
 * "Regular Price", so that (and "MRP") is the price column too: an exported file can be imported
 * back without losing its prices.
 */
const KEY_MAP = {
    name: 'name', description: 'description', price: 'price', regularprice: 'price', mrp: 'price',
    saleprice: 'salePrice', salesprice: 'salePrice',
    category: 'category', sku: 'sku',
    subcategories: 'subCategories', subcategory: 'subCategories', subcats: 'subCategories', subcat: 'subCategories',
    instock: 'inStock', stockquantity: 'stockQuantity', stockqty: 'stockQuantity',
    trackquantity: 'trackQuantity', trackqty: 'trackQuantity',
    lowstockthreshold: 'lowStockThreshold', lowstock: 'lowStockThreshold',
    taxrate: 'taxRate', tax: 'taxRate',
    imageurls: 'imageUrls', imageurl: 'imageUrls', images: 'imageUrls',
    metatitle: 'metaTitle', metadescription: 'metaDescription',
    wholesaleprice: 'wholesalePrice', minwholesaleqty: 'minWholesaleQty', minwholesalequantity: 'minWholesaleQty',
    slug: 'slug',
};

function normalizeImportRow(row) {
    const out = {};
    Object.keys(row).forEach(k => {
        const canonical = KEY_MAP[k.toLowerCase().replace(/[^a-z]/g, '')] || k;
        out[canonical] = row[k];
    });
    return out;
}

/**
 * Prices as stored: price = what the customer pays, compareAtPrice = the struck-through MRP.
 * A missing or unreadable price stays blank. It used to come back as 0, which the review grid
 * then accepted, so a row flagged "Price is required" could be imported at ₹0.
 */
function importPrices(price, salePrice) {
    const regular = isNaN(price) ? '' : price;
    if (salePrice !== null) return { price: salePrice, compareAtPrice: regular === '' ? null : regular };
    return { price: regular, compareAtPrice: null };
}

/**
 * Prices as saved when the import is confirmed. The review grid shows them as "Selling Price"
 * (price, what the customer pays) and "MRP (crossed out)" (compareAtPrice), and the owner may
 * edit either. Returns null when the selling price is missing, unreadable or negative. An MRP
 * that is blank, unreadable or not above the selling price is dropped: a crossed-out price at or
 * below what the customer pays would make no sense.
 */
function confirmPrices(row) {
    const price = parseFloat(String(row.price ?? '').trim());
    if (isNaN(price) || price < 0) return null;
    const mrpRaw = String(row.compareAtPrice ?? '').trim();
    const mrp = mrpRaw === '' ? NaN : parseFloat(mrpRaw);
    return { price, compareAtPrice: !isNaN(mrp) && mrp > price ? mrp : null };
}

/** A list cell: an array from the file check, or comma-separated text after a grid edit. */
const toList = (v) => (Array.isArray(v) ? v : String(v ?? '').split(','))
    .map(x => String(x).trim()).filter(Boolean);

/** A yes/no cell: true/false from the file check, or text ("yes", "no", "true"...) after a grid edit. */
function yesNo(v, fallback) {
    if (typeof v === 'boolean') return v;
    const s = String(v ?? '').trim().toLowerCase();
    if (['yes', 'true', '1'].includes(s)) return true;
    if (['no', 'false', '0'].includes(s)) return false;
    return fallback;
}

const isUrl = (u) => { try { new URL(u); return true; } catch { return false; } };

/**
 * The other review-grid fields as saved when the import is confirmed. A cell the owner edited
 * comes back as text, so each one is read the same whether it was edited or not (edited
 * subcategories, image URLs, In Stock and Track Qty used to be thrown away). Unreadable numbers
 * fall back to the defaults the file check uses.
 */
function confirmFields(row) {
    const int = (v) => parseInt(String(v ?? '').trim(), 10);
    const qty = int(row.stockQuantity);
    const low = int(row.lowStockThreshold);
    const taxRaw = String(row.taxRate ?? '').trim();
    const tax = taxRaw === '' ? NaN : parseFloat(taxRaw);
    return {
        subCategories: toList(row.subCategories),
        imageUrls: toList(row.imageUrls).filter(isUrl),
        inStock: yesNo(row.inStock, true),
        trackQuantity: yesNo(row.trackQuantity, false),
        stockQuantity: qty >= 0 ? qty : 0,
        lowStockThreshold: low >= 0 ? low : 5,
        taxRate: tax >= 0 && tax <= 100 ? tax : null,
    };
}

const blank = (v) => v === undefined || v === null || String(v).trim() === '';

/**
 * Wholesale price and its minimum quantity (both optional). Returns the values to store and any
 * errors, keyed like the other import errors.
 */
function importWholesale(row) {
    const errors = {};
    let wholesalePrice = null;
    let minWholesaleQty = null;
    if (!blank(row.wholesalePrice)) {
        const wp = parseFloat(String(row.wholesalePrice).replace(/[^0-9.]/g, ''));
        if (isNaN(wp) || wp < 0) errors.wholesalePrice = 'Wholesale price must be a number';
        else wholesalePrice = wp;
    }
    if (!blank(row.minWholesaleQty)) {
        const q = Number(String(row.minWholesaleQty).trim());
        if (!Number.isInteger(q) || q < 1) errors.minWholesaleQty = 'Must be a whole number of 1 or more';
        else minWholesaleQty = q;
    }
    return { wholesalePrice, minWholesaleQty, errors };
}

/** A product's URL slug from its own slug column or its name; safe for non-Latin names. */
function productSlug(text) {
    const slug = String(text || '').toLowerCase()
        .replace(/[^a-z0-9\u0900-\u097f\u0600-\u06ff\u4e00-\u9fff-]/g, '-')
        .replace(/-+/g, '-')
        .replace(/^-+|-+$/g, '')
        .substring(0, 80)
        .replace(/-+$/, '');
    return slug;
}

module.exports = { KEY_MAP, normalizeImportRow, importPrices, confirmPrices, confirmFields, importWholesale, productSlug };
