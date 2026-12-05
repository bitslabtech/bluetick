// Product feed for a store, in Google's RSS 2.0 format. The same URL works as a
// Google Merchant Center data source and as a Meta (Facebook/Instagram) catalogue feed.
//
//   GET /api/feeds/:storeSlug/products.xml
//
// Only live stores (active, owner on a plan that includes the store, not hidden from search)
// have a feed. Prices include tax when the store adds GST on top, because Google requires
// tax-inclusive prices in India. One item per product, at its base price.
const express = require('express');
const router = express.Router();
const WaStore = require('../models/WaStore');
const WaProduct = require('../models/WaProduct');
const { loadCategoryIndex, projectProductCategories } = require('../services/storeCategories');
const { storeBaseUrl, productUrl, isStoreSearchable, absoluteImage } = require('../utils/storeSeoMeta');

const MAX_ITEMS = 5000;

const escapeXml = (str) => String(str ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&apos;')
    // characters XML 1.0 does not allow
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');

const plainText = (html, max) => String(html ?? '')
    .replace(/<(br|\/p|\/li|\/h[1-6])\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/[ \t]+/g, ' ').replace(/\s*\n\s*/g, '\n').trim()
    .slice(0, max);

const parseList = (v) => {
    if (Array.isArray(v)) return v;
    if (typeof v === 'string') { try { const p = JSON.parse(v); return Array.isArray(p) ? p : []; } catch { return []; } }
    return [];
};

// The price a customer pays, matching checkout (storeOrderPricing): tax is added on top only
// when the store has tax switched on and its prices exclude tax.
function withTax(amount, product, taxConfig) {
    if (!taxConfig?.enabled || taxConfig.taxInclusive) return amount;
    const rate = (product.taxRate !== null && product.taxRate !== undefined)
        ? (parseFloat(product.taxRate) || 0)
        : (parseFloat(taxConfig.rate) || 0);
    return amount * (1 + rate / 100);
}

const money = (n, currency) => `${n.toFixed(2)} ${currency}`;

function itemXml(store, product, currency) {
    const images = parseList(product.imageUrls).map(absoluteImage).filter(Boolean);
    const price = parseFloat(product.price) || 0;
    if (!images.length || price <= 0) return ''; // Google and Meta reject items without an image or price

    const taxConfig = store.taxConfig || {};
    const regular = parseFloat(product.compareAtPrice) || 0;
    const onSale = regular > price;
    const types = [product.category, ...parseList(product.subCategories).slice(0, 1)].filter(Boolean);
    const description = plainText(product.description, 5000) || product.name;

    const fields = [
        ['g:id', product.sku || product.id],
        ['g:title', String(product.name).slice(0, 150)],
        ['g:description', description],
        ['g:link', productUrl(store, product)],
        ['g:image_link', images[0]],
        ...images.slice(1, 11).map(url => ['g:additional_image_link', url]),
        ['g:availability', product.inStock ? 'in_stock' : 'out_of_stock'],
        ['g:price', money(withTax(onSale ? regular : price, product, taxConfig), currency)],
        ...(onSale ? [['g:sale_price', money(withTax(price, product, taxConfig), currency)]] : []),
        ['g:condition', 'new'],
        ['g:brand', store.name],
        ['g:identifier_exists', 'no'],
        ...(types.length ? [['g:product_type', types.join(' > ')]] : []),
    ];
    return `
    <item>${fields.map(([tag, value]) => `
      <${tag}>${escapeXml(value)}</${tag}>`).join('')}
    </item>`;
}

router.get('/:storeSlug/products.xml', async (req, res) => {
    try {
        const store = await WaStore.findOne({ where: { slug: req.params.storeSlug } });
        if (!store || !(await isStoreSearchable(store))) {
            return res.status(404).type('text/plain').send('No product feed for this store.');
        }
        // Converted stores: category names come from the products' category ids
        const categoryIndex = await loadCategoryIndex(store);
        const products = (await WaProduct.findAll({
            where: { storeId: store.id },
            attributes: ['id', 'name', 'slug', 'description', 'price', 'compareAtPrice', 'taxRate',
                'imageUrls', 'category', 'subCategories', 'categoryId', 'subCategoryIds', 'inStock', 'sku'],
            order: [['createdAt', 'ASC']],
            limit: MAX_ITEMS,
        })).map((p) => projectProductCategories(p.toJSON ? p.toJSON() : { ...p }, categoryIndex));
        const currency = store.currency || 'INR';
        const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0">
  <channel>
    <title>${escapeXml(store.name)}</title>
    <link>${escapeXml(storeBaseUrl(store))}</link>
    <description>${escapeXml(`Products from ${store.name}`)}</description>${products.map(p => itemXml(store, p, currency)).join('')}
  </channel>
</rss>`;
        res.set('Cache-Control', 'public, max-age=900');
        res.type('application/xml').send(xml);
    } catch (err) {
        console.error('Product feed error:', err);
        res.status(500).type('text/plain').send('Could not build the product feed.');
    }
});

module.exports = router;
