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
    jest.spyOn(WaProduct, 'findAll').mockResolvedValue([]);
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
