/**
 * Account deletion: 90-day grace (owner request or superadmin close), restore, delete now, the
 * scheduled purge with uploaded files, and anonymising kept records after 8 years.
 */
const mockUsers = [];
const mockQueries = [];
const mockDeletedFiles = [];
const mockMedia = [];
const mockSettings = { logoUrl: 'https://cdn.x/logos/acme.webp', faviconUrl: null, registerBannerUrl: '' };
const mockTemplates = [{ toJSON: () => ({ components: [{ example: { header_handle: ['https://cdn.x/campaign-media/promo.jpg'] } }] }) }];
const mockTxns = [];
const mockInvoices = [];
const mockTicketsDestroyed = [];

jest.mock('../utils/storageProvider', () => ({ deleteStorageFile: async (url, key) => { mockDeletedFiles.push(key ? `${url}|${key}` : url); } }));
jest.mock('../socket', () => ({ disconnectUser: jest.fn() }));
jest.mock('../models/MediaFile', () => ({ findAll: async ({ where }) => mockMedia.filter((m) => m.userId === where.userId), destroy: async () => 0 }));
jest.mock('../models/Settings', () => ({ findOne: async () => mockSettings, destroy: async () => 0 }));
jest.mock('../models/Template', () => ({ findAll: async () => mockTemplates, destroy: async () => 0 }));
jest.mock('../models/Transaction', () => ({
    findAll: async ({ where }) => mockTxns.filter((t) => t.userId === where.userId),
    update: async (vals, { where }) => { mockTxns.filter((t) => t.userId === where.userId).forEach((t) => Object.assign(t, vals)); },
}));
jest.mock('../models/Invoice', () => ({
    findAll: async ({ where }) => mockInvoices.filter((i) => i.userId === where.userId),
    update: async (vals, { where }) => { mockInvoices.filter((i) => i.userId === where.userId).forEach((i) => Object.assign(i, vals)); },
}));
jest.mock('../models/Ticket', () => ({ destroy: async ({ where }) => { mockTicketsDestroyed.push(where.userId); } }));

const mockFailing = new Set(); // SQL prefixes that throw, to test that one failing step doesn't stop the rest
jest.mock('../config/database', () => ({
    sequelize: {
        QueryTypes: { SELECT: 'SELECT' },
        transaction: async (fn) => fn('tx'),
        query: async (sql) => {
            mockQueries.push(sql);
            for (const p of mockFailing) if (sql.startsWith(p)) throw new Error('boom');
            if (sql.startsWith('SELECT id FROM "WaStores"')) return [{ id: 'store-1' }, { id: 'store-2' }];
            return [[], { rowCount: 0 }];
        },
    },
}));
jest.mock('../models/User', () => ({
    findAll: async ({ where }) => mockUsers.filter((u) => {
        const { Op } = require('sequelize');
        if (where.status === 'deleted' && where[Op.or]) { // releaseDeletedIdentity
            return u.status === 'deleted' && where[Op.or].some((c) => (c.email && c.email === u.email) || (c.phone && u.phone && c.phone.includes(u.phone)));
        }
        if (where.status === 'deleted') {
            const old = u.status === 'deleted' && u.deletedAt && u.deletedAt <= where.deletedAt[Op.lte];
            return where.email ? old && !/^deleted-.*@deleted\.invalid$/.test(u.email) : old;
        }
        if (where.parentUserId !== undefined && where.parentUserId !== null) return u.parentUserId === where.parentUserId && u.status !== 'deleted';
        return !u.isAdmin && u.status !== 'deleted' && u.deletionScheduledFor && u.deletionScheduledFor <= where.deletionScheduledFor[Op.lte];
    }),
}));

const AccountDeletion = require('../services/AccountDeletion');

const user = (over = {}) => ({
    id: 'u', parentUserId: null, isAdmin: false, status: 'active', deletionScheduledFor: null, email: 'o@x.com',
    save: jest.fn(async () => {}), ...over,
});

beforeEach(() => {
    for (const a of [mockUsers, mockQueries, mockDeletedFiles, mockMedia, mockTxns, mockInvoices, mockTicketsDestroyed]) a.length = 0;
    mockFailing.clear();
});

test('request schedules deletion 90 days out; cancel clears it', async () => {
    const u = user();
    const when = await AccountDeletion.requestDeletion(u);
    const days = (when - Date.now()) / 86400000;
    expect(AccountDeletion.GRACE_DAYS).toBe(90);
    expect(days).toBeGreaterThan(89.9);
    expect(days).toBeLessThanOrEqual(90);
    expect(u.deletionScheduledFor).toBe(when);
    await AccountDeletion.cancelDeletion(u);
    expect(u.deletionScheduledFor).toBeNull();
});

test('due owners are purged with their team; future ones are left alone', async () => {
    const due = user({ id: 'owner1', deletionScheduledFor: new Date(Date.now() - 1000) });
    const later = user({ id: 'owner2', deletionScheduledFor: new Date(Date.now() + 86400000) });
    const member = user({ id: 'm1', parentUserId: 'owner1' });
    mockUsers.push(due, later, member);

    const n = await AccountDeletion.runDueDeletions();

    expect(n).toBe(1);
    expect(due.status).toBe('deleted');
    expect(due.password).toMatch(/^\$DELETED\$/);
    expect(due.deletionScheduledFor).toBeNull();
    expect(member.status).toBe('deleted');
    expect(later.status).toBe('active');
    expect(mockQueries.some((q) => q.includes('ChatMessages'))).toBe(true);
});

test('deletion keeps delivery logs but strips their content, and keeps the campaign rows they hang off', async () => {
    const due = user({ id: 'owner3', deletionScheduledFor: new Date(Date.now() - 1000) });
    mockUsers.push(due);
    await AccountDeletion.runDueDeletions();
    const strip = mockQueries.findIndex((q) => q.startsWith('UPDATE "MessageLogs" SET "inboxPayload" = NULL'));
    expect(strip).toBeGreaterThanOrEqual(0);
    expect(mockQueries.some((q) => q.startsWith('UPDATE "Messages" SET "targetConfig"'))).toBe(true);
    expect(mockQueries.some((q) => q.startsWith('DELETE FROM "MessageLogs"') || q.startsWith('DELETE FROM "Messages"'))).toBe(false);
});

test('kept delivery logs are purged only for accounts deleted more than 180 days ago', async () => {
    const day = 86400000;
    mockUsers.push(
        user({ id: 'old', status: 'deleted', deletedAt: new Date(Date.now() - 181 * day) }),
        user({ id: 'recent', status: 'deleted', deletedAt: new Date(Date.now() - 10 * day) }),
        user({ id: 'live', status: 'active' }),
    );
    const n = await AccountDeletion.purgeExpiredLogs();
    expect(n).toBe(1);
    expect(AccountDeletion.LOG_RETENTION_DAYS).toBe(180);
    expect(mockQueries.filter((q) => q.startsWith('DELETE FROM "MessageLogs"'))).toHaveLength(1);
    expect(mockQueries.filter((q) => q.startsWith('DELETE FROM "Messages"'))).toHaveLength(1);
});

test('superadmin close: account locked for 90 days, nothing deleted, and restore brings it back', async () => {
    const u = user({ id: 'closed1' });
    const when = await AccountDeletion.scheduleAdminDeletion(u);
    expect(u.status).toBe('suspended');
    expect((when - Date.now()) / 86400000).toBeGreaterThan(89.9);
    expect(AccountDeletion.isPendingAdminDeletion(u)).toBe(true);
    expect(mockQueries).toHaveLength(0);
    expect(require('../socket').disconnectUser).toHaveBeenCalledWith('closed1');

    await AccountDeletion.restoreAdminDeletion(u);
    expect(u.status).toBe('active');
    expect(u.deletionScheduledFor).toBeNull();
    expect(AccountDeletion.isPendingAdminDeletion(u)).toBe(false);
    expect(u.password).toBeUndefined(); // own password untouched
});

test('the scheduled purge also wipes closed team members and accounts closed by a superadmin', async () => {
    const past = new Date(Date.now() - 1000);
    const closedOwner = user({ id: 'own', status: 'suspended', deletionScheduledFor: past });
    const hisMember = user({ id: 'own-m', parentUserId: 'own', status: 'suspended', deletionScheduledFor: past });
    const closedMember = user({ id: 'solo-m', parentUserId: 'other', status: 'suspended', deletionScheduledFor: past });
    const restoredLater = user({ id: 'future', status: 'suspended', deletionScheduledFor: new Date(Date.now() + 86400000) });
    mockUsers.push(hisMember, closedOwner, closedMember, restoredLater);

    const n = await AccountDeletion.runDueDeletions();
    expect(n).toBe(2); // the owner (with its member) and the other workspace's member
    for (const u of [closedOwner, hisMember, closedMember]) expect(u.status).toBe('deleted');
    expect(closedOwner.deletionScheduledFor).toBeNull();
    expect(restoredLater.status).toBe('suspended');
});

test('delete now wipes at once, with uploaded files: tracked media, branding and template media', async () => {
    mockMedia.push({ userId: 'now1', url: 'https://cdn.x/products/honey.webp', fileKey: 'products/honey.webp' });
    const u = user({ id: 'now1' });
    await AccountDeletion.deleteNow(u);
    expect(u.status).toBe('deleted');
    expect(mockDeletedFiles).toEqual(expect.arrayContaining([
        'https://cdn.x/products/honey.webp|products/honey.webp',
        'https://cdn.x/logos/acme.webp',
        'https://cdn.x/campaign-media/promo.jpg',
    ]));
    expect(mockDeletedFiles).toHaveLength(3);
});

test('8 years after deletion the kept records lose the person\'s details; amounts stay', async () => {
    const yearsAgo = (y) => { const d = new Date(); d.setFullYear(d.getFullYear() - y); d.setDate(d.getDate() - 1); return d; };
    const old = user({ id: 'old8', status: 'deleted', deletedAt: yearsAgo(8), email: 'buyer@acme.in', name: 'Asha', phone: '+9199', company: 'Acme', billingProfile: { gstin: 'X' } });
    const recent = user({ id: 'new7', status: 'deleted', deletedAt: yearsAgo(7), email: 'keep@acme.in', name: 'Ravi' });
    mockUsers.push(old, recent);
    mockTxns.push({ userId: 'old8', amount: 999, userName: 'Asha', userEmail: 'buyer@acme.in', userPhone: '+9199', paymentScreenshotUrls: ['https://cdn.x/payment-screenshots/p.png'] });
    mockInvoices.push({ userId: 'old8', grandTotal: 1178.82, buyerName: 'Asha', buyerGstin: 'X', pdfUrl: 'https://cdn.x/invoices/INV-1.pdf', pdfPath: 'https://cdn.x/invoices/INV-1.pdf' });

    const n = await AccountDeletion.anonymiseExpiredAccounts();
    expect(n).toBe(1);
    expect(old).toMatchObject({ name: 'Deleted user', email: 'deleted-old8@deleted.invalid', phone: null, company: null, billingProfile: null });
    expect(recent.email).toBe('keep@acme.in');
    expect(mockTxns[0]).toMatchObject({ amount: 999, userName: null, userEmail: null, userPhone: null, paymentScreenshotUrls: [] });
    expect(mockInvoices[0]).toMatchObject({ grandTotal: 1178.82, buyerName: 'Deleted customer', buyerGstin: null, pdfUrl: null });
    expect(mockDeletedFiles.sort()).toEqual(['https://cdn.x/invoices/INV-1.pdf', 'https://cdn.x/payment-screenshots/p.png']);
    expect(mockTicketsDestroyed).toEqual(['old8']);
    expect(mockQueries.some((q) => q.startsWith('UPDATE "ActivityLogs"'))).toBe(true);

    // Idempotent: an anonymised account is not processed again
    expect(await AccountDeletion.anonymiseExpiredAccounts()).toBe(0);
});

test('a deleted account lets go of its email and phone for a new sign-up; live accounts are untouched', async () => {
    const old = user({ id: 'd1', status: 'deleted', deletedAt: new Date(), email: 'shop@x.in', phone: '919876543210', name: 'Shop' });
    const live = user({ id: 'l1', email: 'other@x.in', phone: '919000000000' });
    mockUsers.push(old, live);
    expect(await AccountDeletion.releaseDeletedIdentity({ email: 'Shop@x.in', phones: ['+919876543210', '919876543210'] })).toBe(1);
    expect(old).toMatchObject({ email: 'released-d1@deleted.invalid', phone: null, name: 'Shop' });
    expect(old.save).toHaveBeenCalled();
    expect(mockQueries.some((q) => q.includes('ActivityLogs'))).toBe(true); // email blanked from log text now
    expect(live.save).not.toHaveBeenCalled();
    expect(await AccountDeletion.releaseDeletedIdentity({})).toBe(0);
});

test('a released account is still anonymised after 8 years; an anonymised one is not redone', async () => {
    const long = new Date(); long.setFullYear(long.getFullYear() - 9);
    const released = user({ id: 'r1', status: 'deleted', deletedAt: long, email: 'released-r1@deleted.invalid', name: 'Shop' });
    const done = user({ id: 'a1', status: 'deleted', deletedAt: long, email: 'deleted-a1@deleted.invalid', name: 'Deleted user' });
    mockUsers.push(released, done);
    expect(await AccountDeletion.anonymiseExpiredAccounts()).toBe(1);
    expect(released).toMatchObject({ name: 'Deleted user', email: 'deleted-r1@deleted.invalid' });
    expect(done.save).not.toHaveBeenCalled();
});

// Plan bug 5.2: a query against a column that doesn't exist hid every later step, so contacts, flows and
// stores of deleted accounts stayed behind (1,645 contacts on production, cleaned by hand on 12 Dec 2026).
describe('purge removes everything the account owns', () => {
    // Models this file doesn't mock can't load here, so their steps log an error: expected in this test.
    let err;
    beforeEach(() => { err = jest.spyOn(console, 'error').mockImplementation(() => {}); });
    afterEach(() => err.mockRestore());

    test('stores go with all their rows, children before the store row', async () => {
        await AccountDeletion.purgeUser(user({ id: 'shop' }));
        const del = mockQueries.filter((q) => q.startsWith('DELETE FROM "W') || q.startsWith('DELETE FROM "StoreCustomers"'));
        expect(del.map((q) => q.match(/DELETE FROM "(\w+)"/)[1])).toEqual(
            ['WaOrders', 'WaQuotations', 'StoreCustomers', 'WaStoreCoupons', 'WaProducts', 'WaCategories', 'WaStores']);
    });

    test('no query against tables or columns that do not exist; flow states go before contacts and flows', async () => {
        await AccountDeletion.purgeUser(user({ id: 'bot' }));
        expect(mockQueries.some((q) => /ContactMessages/.test(q))).toBe(false);
        const states = mockQueries.find((q) => q.startsWith('DELETE FROM "ContactFlowStates"'));
        expect(states).toMatch(/"contactId" IN \(SELECT id FROM "Contacts"/);
        expect(states).toMatch(/OR "flowId" IN \(SELECT id FROM "Flows"/);
    });

    test('a failing step is logged by name and the other steps still run', async () => {
        mockFailing.add('DELETE FROM "ChatMessages"');
        const u = user({ id: 'half' });
        await AccountDeletion.purgeUser(u);
        expect(mockQueries.some((q) => q.startsWith('DELETE FROM "ContactFlowStates"'))).toBe(true);
        expect(mockQueries.some((q) => q.startsWith('DELETE FROM "WaStores"'))).toBe(true);
        expect(err.mock.calls.map((c) => c[0]).join('\n')).toMatch(/Chat messages of half not deleted: boom/);
        expect(err.mock.calls.map((c) => c[0]).join('\n')).toMatch(/half finished with \d+ part\(s\) not deleted: Chat messages, /);
        expect(u.status).toBe('deleted');
    });
});
