/**
 * Phase 1, last batch (plan bugs 5.3, 5.12–5.18), no database:
 *   5.16 the NFC tap link opens the public vCard page (/vecards/), not a missing /vcard/ page
 *   5.13 media quota = live sum of store and vCard files (not a counter that only went up)
 *   5.3, 5.12, 5.14, 5.15, 5.17, 5.18 are checked in the source (their routes need the whole app);
 *   the 5.15 count SQL was also run on real Postgres by hand.
 */
const fs = require('fs');
const path = require('path');
const express = require('express');
const request = require('supertest');

const mockCardFind = jest.fn();
const mockMediaFind = jest.fn();
jest.mock('../models/NfcCard', () => ({ findOne: (...a) => mockCardFind(...a) }));
jest.mock('../models/Vcard', () => ({}));
jest.mock('../models/MediaFile', () => ({ findOne: (...a) => mockMediaFind(...a) }));

const src = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

describe('5.16 NFC redirect', () => {
    const app = express();
    app.use('/n', require('../routes/publicNfc'));
    beforeAll(() => { process.env.FRONTEND_URL = 'https://app.example'; });

    test('an assigned card opens its public vCard page', async () => {
        mockCardFind.mockResolvedValue({ status: 'assigned', vcard: { slug: 'ravi kumar' } });
        const res = await request(app).get('/n/ab12');
        expect(res.status).toBe(302);
        expect(res.headers.location).toBe('https://app.example/vecards/ravi%20kumar');
    });

    test('an unassigned card still goes to setup', async () => {
        mockCardFind.mockResolvedValue({ status: 'unassigned', vcard: null });
        const res = await request(app).get('/n/ab12');
        expect(res.headers.location).toBe('https://app.example/nfc/setup/AB12');
    });
});

describe('5.13 media quota', () => {
    const { quotaBytesUsed, RESTRICTED_SOURCES } = require('../utils/mediaQuota');

    test('sums the live size of the account\'s store and vCard files', async () => {
        mockMediaFind.mockResolvedValue({ total: '5242880' });
        await expect(quotaBytesUsed('u1')).resolves.toBe(5242880);
        const { where } = mockMediaFind.mock.calls[0][0];
        expect(where.userId).toBe('u1');
        expect(RESTRICTED_SOURCES).toEqual(['wastore', 'vcard']);
    });

    test('no files means 0', async () => {
        mockMediaFind.mockResolvedValue({ total: null });
        await expect(quotaBytesUsed('u1')).resolves.toBe(0);
    });

    test('the upload check and the quota alert no longer read the counter', () => {
        expect(src('utils/storageProvider.js')).not.toMatch(/Number\(user\.mediaStorageUsed/);
        expect(src('utils/storageProvider.js')).toMatch(/require\('\.\/mediaQuota'\)\.quotaBytesUsed\(req\.user\.id\)/);
        expect(src('utils/scheduler.js')).not.toMatch(/user\.mediaStorageUsed/);
    });
});

describe('source checks', () => {
    test('5.3 a product update that leaves out subcategories or the tax slab keeps the product\'s own', () => {
        const ws = src('routes/wastore.js');
        const update = ws.slice(ws.indexOf("router.put('/products/:productId'"), ws.indexOf('if (!payload.slug && payload.name)', ws.indexOf("router.put('/products/:productId'")));
        expect(update).not.toMatch(/payload\.subCategories = \[\];/);
        expect(update).toMatch(/payload\.taxRate !== undefined \? payload\.taxRate : product\.taxRate/);
    });

    test('5.12 usage breakdown reads delivered and failed from the ledger', () => {
        const b = src('routes/billing.js');
        expect(b).not.toMatch(/delivered: c\.deliveredCount/);
        expect(b).toMatch(/delivered: ledger\[c\.id\]\?\.delivered \|\| 0/);
    });

    test('5.14 the call conversation is created without the missing status column', () => {
        expect(src('services/CallService.js')).not.toMatch(/status: 'open', unreadCount/);
    });

    test('5.15 contacts list returns account-wide status counts and the page shows them', () => {
        expect(src('routes/contacts.js')).toMatch(/statusCounts: statusRows\[0\]/);
        const page = fs.readFileSync(path.join(__dirname, '..', '..', 'client', 'src', 'pages', 'Contacts.jsx'), 'utf8');
        expect(page).toMatch(/statusCounts\?\.notOnWhatsApp \?\?/);
        expect(page).toMatch(/statusCounts\?\.optedOut \?\?/);
    });

    test('5.17 and 5.18 read the API responses as they are', () => {
        const client = (f) => fs.readFileSync(path.join(__dirname, '..', '..', 'client', 'src', 'pages', f), 'utf8');
        expect(client('FlowBot/FlowConfigurator.jsx')).toMatch(/Array\.isArray\(res\.data\) \? res\.data : res\.data\?\.flows/);
        expect(client('Referrals.jsx')).not.toMatch(/meRes\.data\.user\.techPartnerStatus/);
    });
});
