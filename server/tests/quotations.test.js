/**
 * Store Quotations routes: store isolation, Online store permission, server-side totals,
 * per-store numbering, and that the PDF renders (Disc % column only when used).
 */
const express = require('express');
const request = require('supertest');

const mockStores = [];
const mockQuotes = [];
let mockUser = null;

jest.mock('../middleware/auth', () => (req, res, next) => { req.user = { ...mockUser }; next(); });
jest.mock('../config/database', () => ({
    sequelize: {
        transaction: async (fn) => fn({ LOCK: { UPDATE: 'UPDATE' } }),
        where: (...args) => ({ where: args }),
        json: (p) => ({ json: p }),
    },
}));

const mockMatches = (row, where = {}) => Object.entries(where).every(([k, v]) => {
    if (typeof k === 'symbol') return true;
    if (Array.isArray(v)) return v.includes(row[k]);
    if (v && typeof v === 'object') return true; // operator objects: not needed for these tests
    return row[k] === v;
});
const mockRow = (data) => ({
    ...data,
    get() { const { get, update, destroy, toJSON, ...plain } = this; return JSON.parse(JSON.stringify(plain)); },
    async update(fields) { Object.assign(this, fields); return this; },
    async destroy() { const i = mockQuotes.indexOf(this); if (i >= 0) mockQuotes.splice(i, 1); this.deleted = true; },
    toJSON() { return this.get(); },
});

jest.mock('../models/WaStore', () => ({
    findOne: async ({ where }) => mockStores.find((s) => mockMatches(s, where)) || null,
}));
jest.mock('../models/WaQuotation', () => ({
    findOne: async ({ where }) => mockQuotes.find((q) => mockMatches(q, where)) || null,
    max: async (field, { where }) => Math.max(0, ...mockQuotes.filter((q) => q.storeId === where.storeId).map((q) => q.seq)),
    create: async (data) => { const r = mockRow({ id: `00000000-0000-4000-8000-${String(mockQuotes.length + 100).padStart(12, '0')}`, ...data }); mockQuotes.push(r); return r; },
    update: async () => [0],
    findAndCountAll: async ({ where }) => { const rows = mockQuotes.filter((q) => q.storeId === where.storeId); return { rows, count: rows.length }; },
}));
const mockProducts = [];
jest.mock('../models/WaProduct', () => ({
    findAll: async ({ where }) => mockProducts.filter((p) => where.id.includes(p.id) && p.storeId === where.storeId),
}));
const mockCustomers = [];
jest.mock('../models/StoreCustomer', () => ({
    findOne: async ({ where }) => mockCustomers.find((c) => c.id === where.id && c.storeId === where.storeId) || null,
    findAll: async ({ where }) => mockCustomers.filter((c) => c.storeId === where.storeId),
}));

const router = require('../routes/wastoreQuotations');
const app = express();
app.use(express.json());
app.use('/api/wastore/:storeId/quotations', router);

const STORE_A = '11111111-1111-4111-8111-111111111111';
const STORE_B = '22222222-2222-4222-8222-222222222222';
const OWNER_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const OWNER_B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const PRODUCT_A = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeea';
const PRODUCT_B = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeeb';

const owner = (id) => ({ id, realId: id, parentUserId: null, teamRole: 'owner' });
const body = {
    customer: { name: 'Bunty', state: 'Maharashtra' },
    items: [{ productId: PRODUCT_A, name: 'MAGIC HANDLE PROFILE ROSEGOLD 2400MM', sku: 'HAMGHP-RG', qty: 1, unit: 'Length', rate: 2750, discountPct: 50, gstRate: 18 }],
    grandTotal: 1, // the client's numbers are ignored
};
const bodyB = { ...body, items: [{ ...body.items[0], productId: PRODUCT_B }] };

beforeEach(() => {
    mockStores.length = 0;
    mockCustomers.length = 0;
    mockProducts.length = 0;
    mockProducts.push(
        { id: PRODUCT_A, storeId: STORE_A, name: 'MAGIC HANDLE PROFILE ROSEGOLD 2400MM', sku: 'HAMGHP-RG' },
        { id: PRODUCT_B, storeId: STORE_B, name: 'MAGIC HANDLE PROFILE ROSEGOLD 2400MM', sku: 'HAMGHP-RG' },
    );
    mockQuotes.length = 0;
    mockStores.push(
        { id: STORE_A, userId: OWNER_A, name: 'Store A', currency: 'INR', state: 'Maharashtra', quotationConfig: {}, taxConfig: {}, async update(f) { Object.assign(this, f); } },
        { id: STORE_B, userId: OWNER_B, name: 'Store B', currency: 'INR', quotationConfig: {}, taxConfig: {}, async update(f) { Object.assign(this, f); } },
    );
    mockUser = owner(OWNER_A);
});

test('creating a quotation recalculates totals on the server and numbers it per store', async () => {
    const res = await request(app).post(`/api/wastore/${STORE_A}/quotations`).send(body);
    expect(res.status).toBe(201);
    expect(res.body.number).toBe('QT-0001');
    expect(res.body.grandTotal).toBe(1623);
    expect(res.body.supplyType).toBe('intra');
    expect(res.body.status).toBe('draft');

    const second = await request(app).post(`/api/wastore/${STORE_A}/quotations`).send(body);
    expect(second.body.number).toBe('QT-0002');

    mockUser = owner(OWNER_B);
    const other = await request(app).post(`/api/wastore/${STORE_B}/quotations`).send(bodyB);
    expect(other.body.number).toBe('QT-0001'); // each store has its own sequence
});

test('a Store A user cannot reach Store B or its quotations, even with exact ids (404)', async () => {
    mockUser = owner(OWNER_B);
    const created = await request(app).post(`/api/wastore/${STORE_B}/quotations`).send(bodyB);
    const qid = created.body.id;

    mockUser = owner(OWNER_A);
    const viaStoreB = [
        request(app).get(`/api/wastore/${STORE_B}/quotations`),
        request(app).get(`/api/wastore/${STORE_B}/quotations/${qid}`),
        request(app).patch(`/api/wastore/${STORE_B}/quotations/${qid}`).send({ notes: 'x' }),
        request(app).delete(`/api/wastore/${STORE_B}/quotations/${qid}`),
        request(app).get(`/api/wastore/${STORE_B}/quotations/${qid}/pdf`),
        request(app).get(`/api/wastore/${STORE_B}/quotations/settings`),
    ];
    // Through their own store id, Store B's quotation id must not resolve either.
    const viaStoreA = [
        request(app).get(`/api/wastore/${STORE_A}/quotations/${qid}`),
        request(app).patch(`/api/wastore/${STORE_A}/quotations/${qid}/status`).send({ status: 'accepted' }),
        request(app).post(`/api/wastore/${STORE_A}/quotations/${qid}/duplicate`),
        request(app).delete(`/api/wastore/${STORE_A}/quotations/${qid}`),
        request(app).get(`/api/wastore/${STORE_A}/quotations/${qid}/pdf`),
    ];
    for (const res of await Promise.all([...viaStoreB, ...viaStoreA])) expect(res.status).toBe(404);
    expect(mockQuotes).toHaveLength(1);
    expect(mockQuotes[0].status).toBe('draft');
});

test('team members: custom role needs Online store access; with it they manage the owner\'s store', async () => {
    mockUser = { id: OWNER_A, realId: 'member-1', parentUserId: OWNER_A, teamRole: 'custom', teamPermissions: ['menu_contacts'] };
    expect((await request(app).get(`/api/wastore/${STORE_A}/quotations`)).status).toBe(403);
    expect((await request(app).post(`/api/wastore/${STORE_A}/quotations`).send(body)).status).toBe(403);

    mockUser.teamPermissions = ['menu_wastore'];
    const res = await request(app).post(`/api/wastore/${STORE_A}/quotations`).send(body);
    expect(res.status).toBe(201);
    expect(res.body.createdBy).toBe('member-1');
});

test('invalid input is refused with a message', async () => {
    const noItems = await request(app).post(`/api/wastore/${STORE_A}/quotations`).send({ customer: { name: 'X' }, items: [] });
    expect(noItems.status).toBe(400);
    expect(noItems.body.error).toMatch(/at least one line/);
    const noName = await request(app).post(`/api/wastore/${STORE_A}/quotations`).send({ items: body.items });
    expect(noName.status).toBe(400);
    const badDisc = await request(app).post(`/api/wastore/${STORE_A}/quotations`)
        .send({ ...body, items: [{ ...body.items[0], discountPct: 120 }] });
    expect(badDisc.status).toBe(400);
});

test('another state switches to IGST automatically', async () => {
    const res = await request(app).post(`/api/wastore/${STORE_A}/quotations`)
        .send({ ...body, customer: { name: 'Delhi buyer', state: 'Delhi' } });
    expect(res.body.supplyType).toBe('inter');
    expect(res.body.taxBreakup.map((t) => t.type)).toEqual(['IGST']);
});

test('update, status, duplicate and delete', async () => {
    const { body: q } = await request(app).post(`/api/wastore/${STORE_A}/quotations`).send(body);
    const upd = await request(app).patch(`/api/wastore/${STORE_A}/quotations/${q.id}`)
        .send({ items: [{ ...body.items[0], discountPct: 0 }] });
    expect(upd.body.grandTotal).toBe(3245);

    expect((await request(app).patch(`/api/wastore/${STORE_A}/quotations/${q.id}/status`).send({ status: 'nope' })).status).toBe(400);
    const st = await request(app).patch(`/api/wastore/${STORE_A}/quotations/${q.id}/status`).send({ status: 'sent' });
    expect(st.body.status).toBe('sent');

    const dup = await request(app).post(`/api/wastore/${STORE_A}/quotations/${q.id}/duplicate`);
    expect(dup.status).toBe(201);
    expect(dup.body.number).toBe('QT-0002');
    expect(dup.body.status).toBe('draft');
    expect(dup.body.grandTotal).toBe(3245);

    expect((await request(app).delete(`/api/wastore/${STORE_A}/quotations/${q.id}`)).body).toEqual({ success: true });
    expect((await request(app).get(`/api/wastore/${STORE_A}/quotations/${q.id}`)).status).toBe(404);
});

test('settings fall back to store details and can be saved', async () => {
    const get = await request(app).get(`/api/wastore/${STORE_A}/quotations/settings`);
    expect(get.body.effective).toMatchObject({ title: 'Quotation', prefix: 'QT-', businessName: 'Store A', roundOff: true });
    const put = await request(app).put(`/api/wastore/${STORE_A}/quotations/settings`).send({ title: 'Estimation', prefix: 'EST-', validityDays: 30 });
    expect(put.body.effective).toMatchObject({ title: 'Estimation', prefix: 'EST-', validityDays: 30 });
    const bad = await request(app).put(`/api/wastore/${STORE_A}/quotations/settings`).send({ validityDays: 999 });
    expect(bad.status).toBe(400);
});

describe('PDF', () => {
    const { buildQuotationPdf } = require('../utils/quotationPdf');
    const { calculateQuotation } = require('../utils/quotationTotals');
    const config = { title: 'Estimation', businessName: 'Store A', gstin: '27ABCDE1234F1Z5', showAmountInWords: true };
    const build = (items) => {
        const t = calculateQuotation({ items });
        return buildQuotationPdf({ number: 'QT-0001', issueDate: '2026-10-24', customer: { name: 'Bunty' }, currency: 'INR', terms: 'Exchange within 30 days', ...t }, config, null);
    };
    // pdfmake compresses page content, so check structure rather than text.
    const pages = (buf) => (buf.toString('latin1').match(/\/Type \/Page\b/g) || []).length;

    test('the sample renders as a one-page PDF over HTTP', async () => {
        const { body: q } = await request(app).post(`/api/wastore/${STORE_A}/quotations`).send(body);
        const res = await request(app).get(`/api/wastore/${STORE_A}/quotations/${q.id}/pdf`).buffer(true)
            .parse((r, cb) => { const chunks = []; r.on('data', (c) => chunks.push(c)); r.on('end', () => cb(null, Buffer.concat(chunks))); });
        expect(res.status).toBe(200);
        expect(res.headers['content-type']).toBe('application/pdf');
        expect(res.headers['content-disposition']).toBe('attachment; filename="QT-0001-Bunty.pdf"');
        expect(res.body.subarray(0, 4).toString()).toBe('%PDF');
        expect(pages(res.body)).toBe(1);
    });

    test('long quotes break across pages', async () => {
        const many = Array.from({ length: 80 }, (_, i) => ({ name: `Item ${i + 1} with a fairly long description`, sku: `SKU-${i}`, qty: 1, rate: 100, gstRate: 18 }));
        expect(pages(await build(many))).toBeGreaterThan(1);
    });

    test('Disc % column appears only when a line has a discount', async () => {
        const spy = jest.spyOn(require('pdfmake'), 'createPdf');
        await build([{ name: 'A', qty: 1, rate: 100 }]);
        await build([{ name: 'A', qty: 1, rate: 100, discountPct: 10 }, { name: 'B', qty: 1, rate: 100 }]);
        const headers = spy.mock.calls.map(([doc]) => doc.content.find((c) => c.table).table.body[0].map((h) => h.text));
        spy.mockRestore();
        expect(headers[0]).not.toContain('Disc %');
        expect(headers[1]).toContain('Disc %');
    });
});

test('customer picker lists only this store\'s customers, and links to other stores\' customers are dropped', async () => {
    const mine = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
    const theirs = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
    mockCustomers.push(
        { id: mine, storeId: STORE_A, name: 'Bunty', phone: '919820000000', email: null,
            savedAddresses: [{ address: 'Andheri West', city: 'Mumbai', state: 'Maharashtra', pincode: '400058', isDefault: true }] },
        { id: theirs, storeId: STORE_B, name: 'Someone else', phone: '919999999999', savedAddresses: [] },
    );

    const list = await request(app).get(`/api/wastore/${STORE_A}/quotations/customers`);
    expect(list.status).toBe(200);
    expect(list.body.customers).toEqual([
        { id: mine, name: 'Bunty', email: '', phone: '+919820000000', address: 'Andheri West, Mumbai, 400058', state: 'Maharashtra' },
    ]);

    const linked = await request(app).post(`/api/wastore/${STORE_A}/quotations`).send({ ...body, storeCustomerId: mine });
    expect(linked.body.storeCustomerId).toBe(mine);
    const foreign = await request(app).post(`/api/wastore/${STORE_A}/quotations`).send({ ...body, storeCustomerId: theirs });
    expect(foreign.status).toBe(201);
    expect(foreign.body.storeCustomerId).toBeNull();
});

test('lines must come from this store\'s catalog; name and SKU are taken from the catalog', async () => {
    const custom = await request(app).post(`/api/wastore/${STORE_A}/quotations`)
        .send({ ...body, items: [{ name: 'Typed in', qty: 1, rate: 10 }] });
    expect(custom.status).toBe(400);
    expect(custom.body.error).toMatch(/Line 1: pick this item from your catalog/);

    const foreign = await request(app).post(`/api/wastore/${STORE_A}/quotations`)
        .send({ ...body, items: [{ ...body.items[0], productId: PRODUCT_B }] });
    expect(foreign.status).toBe(400);

    const renamed = await request(app).post(`/api/wastore/${STORE_A}/quotations`)
        .send({ ...body, items: [{ ...body.items[0], name: 'Something else', sku: 'X', rate: 2500 }] });
    expect(renamed.status).toBe(201);
    expect(renamed.body.items[0]).toMatchObject({ name: 'MAGIC HANDLE PROFILE ROSEGOLD 2400MM', sku: 'HAMGHP-RG', rate: 2500 });

    // Editing only the notes of a quote whose product was later deleted still works.
    mockProducts.length = 0;
    const notes = await request(app).patch(`/api/wastore/${STORE_A}/quotations/${renamed.body.id}`).send({ notes: 'Call before delivery' });
    expect(notes.status).toBe(200);
    expect(notes.body.notes).toBe('Call before delivery');
});
