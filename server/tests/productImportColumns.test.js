/**
 * Store products: a file made with "Export Products" can be imported back (found on staging:
 * the export's "Regular Price" column was ignored, and the missing price came back as 0, which
 * the review grid accepted, so products would have been imported at ₹0).
 */
const { normalizeImportRow, importPrices, importWholesale, productSlug } = require('../utils/productImportColumns');

test("the export's column names are read back", () => {
    // As the client sends them: header names lowercased
    const row = normalizeImportRow({
        'name': 'Export Honey', 'regular price': '350.00', 'sale price': '', 'in stock': 'Yes',
        'stock quantity': '4', 'tax rate': '5', 'image urls': 'https://x/y.png', 'meta title': 'Honey',
    });
    expect(row).toMatchObject({
        name: 'Export Honey', price: '350.00', salePrice: '', inStock: 'Yes',
        stockQuantity: '4', taxRate: '5', imageUrls: 'https://x/y.png', metaTitle: 'Honey',
    });
});

test('the template names still work, in any case', () => {
    expect(normalizeImportRow({ price: '10', saleprice: '8', instock: 'no' }))
        .toEqual({ price: '10', salePrice: '8', inStock: 'no' });
    expect(normalizeImportRow({ MRP: '99' })).toEqual({ price: '99' });
});

test('a missing price stays blank instead of becoming 0', () => {
    expect(importPrices(NaN, null)).toEqual({ price: '', compareAtPrice: null });
});

test('prices as before: sale price is what the customer pays, regular is struck through', () => {
    expect(importPrices(350, null)).toEqual({ price: 350, compareAtPrice: null });
    expect(importPrices(350, 300)).toEqual({ price: 300, compareAtPrice: 350 });
    expect(importPrices(NaN, 300)).toEqual({ price: 300, compareAtPrice: null });
});

test("the export's wholesale and slug columns are read back", () => {
    const row = normalizeImportRow({ 'wholesale price': '300.00', 'min wholesale qty': '10', 'slug': 'export-honey' });
    expect(row).toEqual({ wholesalePrice: '300.00', minWholesaleQty: '10', slug: 'export-honey' });
    expect(importWholesale(row)).toEqual({ wholesalePrice: 300, minWholesaleQty: 10, errors: {} });
});

test('wholesale columns are optional; unreadable values are reported and left empty', () => {
    expect(importWholesale({ wholesalePrice: '', minWholesaleQty: '' })).toEqual({ wholesalePrice: null, minWholesaleQty: null, errors: {} });
    expect(importWholesale({})).toEqual({ wholesalePrice: null, minWholesaleQty: null, errors: {} });
    expect(importWholesale({ wholesalePrice: '₹1,200' }).wholesalePrice).toBe(1200);
    const bad = importWholesale({ wholesalePrice: 'abc', minWholesaleQty: '2.5' });
    expect(bad.wholesalePrice).toBeNull();
    expect(bad.minWholesaleQty).toBeNull();
    expect(Object.keys(bad.errors).sort()).toEqual(['minWholesaleQty', 'wholesalePrice']);
    expect(importWholesale({ minWholesaleQty: '0' }).errors.minWholesaleQty).toBeTruthy();
});

test('slugs: cleaned the same way for a slug column or a name, non-Latin names kept', () => {
    expect(productSlug('Export Honey')).toBe('export-honey');
    expect(productSlug('  My Slug!! ')).toBe('my-slug');
    expect(productSlug('शहद')).toBe('शहद');
    expect(productSlug('')).toBe('');
    expect(productSlug('!!!')).toBe('');
    expect(productSlug('a'.repeat(79) + '-b')).toBe('a'.repeat(79));
});
