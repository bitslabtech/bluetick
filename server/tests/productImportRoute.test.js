/**
 * Store product import, through the real routes: an exported file (its own column names) is
 * checked and then saved with its prices, wholesale price, minimum quantity and slug. Models are
 * stubbed; no database.
 */
const express = require('express');
const request = require('supertest');

jest.mock('../middleware/auth', () => (req, res, next) => { req.user = { id: 'owner-1' }; next(); });
jest.mock('../services/storeCategories', () => ({
    ...jest.requireActual('../services/storeCategories'),
    syncStoreQuietly: jest.fn(async () => {}),
}));

const WaStore = require('../models/WaStore');
const WaProduct = require('../models/WaProduct');

const STORE = '11111111-1111-4111-8111-111111111111';
const store = { id: STORE, categories: [], update: jest.fn() };
let saved;

beforeEach(() => {
    saved = [];
    jest.spyOn(WaStore, 'findOne').mockResolvedValue(store);
    // The store's SKUs and slugs, read once (Phase 3 batch 6): one product already uses the slug export-honey
    jest.spyOn(WaProduct, 'findAll').mockImplementation(async ({ attributes } = {}) => (Array.isArray(attributes) && attributes.includes('slug') ? [{ sku: null, slug: 'export-honey' }] : []));
    // One product already uses the slug "export-honey"
    jest.spyOn(WaProduct, 'findOne').mockImplementation(async ({ where }) => (where.slug === 'export-honey' ? { id: 'p0' } : null));
    jest.spyOn(WaProduct, 'bulkCreate').mockImplementation(async (rows) => { saved.push(...rows); return rows; });
});
afterEach(() => jest.restoreAllMocks());

const app = express();
app.use(express.json());
app.use('/api/wastore', require('../routes/wastore'));

// Rows as the client sends an "Export Products" file: header names lowercased
const exported = [
    { 'name': 'Export Honey', 'regular price': '350.00', 'sale price': '300', 'in stock': 'Yes',
      'wholesale price': '250', 'min wholesale qty': '10', 'slug': 'export-honey' },
    { 'name': 'Export Tea', 'regular price': '120.00', 'sale price': '', 'in stock': 'Yes',
      'wholesale price': '', 'min wholesale qty': '', 'slug': '' },
    { 'name': 'Export Tea', 'regular price': '130', 'wholesale price': 'abc' },
];

test('an exported file is checked with its prices, then saved with every exported field', async () => {
    const parsed = await request(app).post(`/api/wastore/${STORE}/products/import/parse`).send({ rows: exported });
    expect(parsed.status).toBe(200);
    const rows = parsed.body.rows;
    expect(rows.map(r => r._status)).toEqual(['valid', 'valid', 'warning']);
    expect(rows[0]).toMatchObject({ price: 300, compareAtPrice: 350, wholesalePrice: 250, minWholesaleQty: 10, slug: 'export-honey' });
    expect(rows[1]).toMatchObject({ price: 120, compareAtPrice: null, wholesalePrice: null, minWholesaleQty: null, slug: null });
    expect(rows[2]._warnings.wholesalePrice).toMatch(/left empty/);

    const confirmed = await request(app).post(`/api/wastore/${STORE}/products/import/confirm`).send({ rows });
    expect(confirmed.status).toBe(200);
    expect(confirmed.body.imported).toBe(3);
    expect(saved.map(p => [p.name, p.price, p.compareAtPrice, p.wholesalePrice, p.minWholesaleQty, p.slug])).toEqual([
        ['Export Honey', 300, 350, 250, 10, 'export-honey-1'], // slug taken in the store
        ['Export Tea', 120, null, null, null, 'export-tea'],
        ['Export Tea', 130, null, null, null, 'export-tea-1'], // same name in the same file
    ]);
});

test('a row with no readable price is an error and is never saved at 0', async () => {
    const parsed = await request(app).post(`/api/wastore/${STORE}/products/import/parse`)
        .send({ rows: [{ 'name': 'No Price', 'regular price': '' }] });
    expect(parsed.body.rows[0]._status).toBe('error');
    expect(parsed.body.rows[0].price).toBe('');

    // Even if a client sends it anyway, confirm skips it
    const confirmed = await request(app).post(`/api/wastore/${STORE}/products/import/confirm`).send({ rows: parsed.body.rows });
    expect(confirmed.body).toMatchObject({ imported: 0, skipped: 1 });
    expect(saved).toEqual([]);
});

test('prices edited in the review grid are saved: Selling Price and MRP (crossed out)', async () => {
    const parsed = await request(app).post(`/api/wastore/${STORE}/products/import/parse`)
        .send({ rows: [
            { 'name': 'Grid A', 'price': '699', 'salePrice': '499' },
            { 'name': 'Grid B', 'price': '200' },
            { 'name': 'Grid C', 'price': '300', 'salePrice': '250' },
            { 'name': 'Grid D', 'price': '150' },
        ] });
    const rows = parsed.body.rows;
    // What the grid shows: price = selling price, compareAtPrice = MRP
    expect(rows.map(r => [r.price, r.compareAtPrice])).toEqual([[499, 699], [200, null], [250, 300], [150, null]]);

    // The owner edits cells (the grid sends edited cells as text)
    rows[0].price = '449';            // new selling price, MRP kept
    rows[1].compareAtPrice = '249';   // adds an MRP
    rows[2].compareAtPrice = '';      // removes the MRP
    rows[3].compareAtPrice = '120';   // MRP below the selling price: dropped

    const confirmed = await request(app).post(`/api/wastore/${STORE}/products/import/confirm`).send({ rows });
    expect(confirmed.body.imported).toBe(4);
    expect(saved.map(p => [p.name, p.price, p.compareAtPrice])).toEqual([
        ['Grid A', 449, 699],
        ['Grid B', 200, 249],
        ['Grid C', 250, null],
        ['Grid D', 150, null],
    ]);
});

test('a negative selling price is never saved', async () => {
    const confirmed = await request(app).post(`/api/wastore/${STORE}/products/import/confirm`)
        .send({ rows: [{ name: 'Neg', price: '-5', _rowNum: 2 }] });
    expect(confirmed.body).toMatchObject({ imported: 0, skipped: 1 });
    expect(saved).toEqual([]);
});

test('other cells edited in the review grid are saved too (they come back as text)', async () => {
    const parsed = await request(app).post(`/api/wastore/${STORE}/products/import/parse`)
        .send({ rows: [{ name: 'Edited', price: '100', subCategories: 'Old', imageUrls: 'https://example.com/a.jpg', inStock: 'yes', trackQuantity: 'no', taxRate: '18' }] });
    const row = parsed.body.rows[0];
    // What the owner typed in the grid
    Object.assign(row, {
        subCategories: 'Cotton, Casual', imageUrls: 'https://example.com/b.jpg, not a url',
        inStock: 'no', trackQuantity: 'yes', stockQuantity: '7', taxRate: '',
    });
    await request(app).post(`/api/wastore/${STORE}/products/import/confirm`).send({ rows: [row] });
    expect(saved[0]).toMatchObject({
        subCategories: ['Cotton', 'Casual'], imageUrls: ['https://example.com/b.jpg'],
        inStock: false, trackQuantity: true, stockQuantity: 7, taxRate: null,
    });
});

test('the template has every column the import reads, and its instruction row is marked', async () => {
    const XLSX = require('xlsx');
    const res = await request(app).get(`/api/wastore/${STORE}/products/import-template`)
        .buffer(true).parse((r, cb) => { const d = []; r.on('data', c => d.push(c)); r.on('end', () => cb(null, Buffer.concat(d))); });
    expect(res.status).toBe(200);
    const sheet = XLSX.read(res.body, { type: 'buffer' }).Sheets.Products;
    const [header, hint, sample] = XLSX.utils.sheet_to_json(sheet, { header: 1 });
    expect(header).toEqual(expect.arrayContaining(['name', 'price', 'salePrice', 'wholesalePrice', 'minWholesaleQty', 'slug']));
    expect(header).toHaveLength(sample.length);
    expect(hint[0]).toMatch(/^REQUIRED\s*[:\-–—]/); // the client skips this row
    // The template's sample rows pass the file check with their prices as intended
    const rows = XLSX.utils.sheet_to_json(sheet, { defval: '', raw: false }).slice(1);
    const parsed = await request(app).post(`/api/wastore/${STORE}/products/import/parse`).send({ rows });
    expect(parsed.body.rows.map(r => r._status)).toEqual(['valid', 'valid', 'valid']);
    expect(parsed.body.rows[0]).toMatchObject({ price: 499, compareAtPrice: 699, wholesalePrice: 420, minWholesaleQty: 10 });
});
