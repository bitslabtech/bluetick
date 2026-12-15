/**
 * Database plan, Phase 5a (last step): WhatsappAccounts is the only place the account is kept, so the
 * writers in services/whatsappAccounts.js write it directly: saveStatus, saveManualKeys, saveSignup, disconnect.
 * (The same flows were run on a real Postgres too.)
 */
let mockRows = []; // in-memory WhatsappAccounts, one per owner
const mockUsers = {};
jest.mock('../config/database', () => ({ sequelize: {} }));
jest.mock('../models/User', () => ({ findByPk: async (id) => mockUsers[id] || null }));
jest.mock('../models/WhatsappAccount', () => {
    const make = (v) => Object.assign(v, {
        update: async function (patch) {
            const other = mockRows.find((r) => r !== this && patch.phoneNumberId && r.phoneNumberId === patch.phoneNumberId);
            if (other) { const e = new Error('dup'); e.name = 'SequelizeUniqueConstraintError'; throw e; }
            Object.assign(this, patch);
        },
        destroy: async function () { mockRows = mockRows.filter((r) => r !== this); },
    });
    return {
        findOne: async ({ where }) => mockRows.find((r) => r.ownerId === where.ownerId) || null,
        create: async (v) => { const r = make({ ...v }); mockRows.push(r); return r; },
        destroy: async ({ where }) => { mockRows = mockRows.filter((r) => r.ownerId !== where.ownerId); },
        __make: make,
    };
});
const WhatsappAccount = require('../models/WhatsappAccount');
const wa = require('../services/whatsappAccounts');

const add = (v) => { const r = WhatsappAccount.__make({ ...v }); mockRows.push(r); return r; };
const user = (x = {}) => ({ id: 'o1', metaBusinessId: 'OLD-B', save: jest.fn().mockResolvedValue(undefined), ...x });
beforeEach(() => { mockRows = []; for (const k of Object.keys(mockUsers)) delete mockUsers[k]; mockUsers.o1 = user(); });

describe('saveStatus', () => {
    test('writes only the status fields it was given, by User-shaped name, and keeps the digits in step', async () => {
        const r = add({ ownerId: 'o1', source: 'user', phoneNumberId: 'P1', tier: 'TIER_250', qualityRating: 'GREEN' });
        expect(await wa.saveStatus('o1', { metaQualityRating: 'RED', metaTier: 'TIER_1K', metaDisplayPhoneNumber: '+91 98765 43210' })).toBe(true);
        expect(r).toMatchObject({ qualityRating: 'RED', tier: 'TIER_1K', displayPhoneNumber: '+91 98765 43210', phoneDigits: '919876543210' });
    });
    test('ignores fields that are not status, and saves nothing without an account', async () => {
        add({ ownerId: 'o1', source: 'user', phoneNumberId: 'P1' });
        expect(await wa.saveStatus('o1', { fbAccessToken: 'x', wabaId: 'w', plan: 'FREE' })).toBe(false);
        expect(await wa.saveStatus(null, { metaTier: 'x' })).toBe(false);
        expect(await wa.saveStatus('nobody', { metaTier: 'x' })).toBe(false);
    });
    test('undefined becomes null; a number that is another owner\'s is refused, logged, not thrown', async () => {
        const r = add({ ownerId: 'o1', source: 'user', phoneNumberId: 'P1', accountAlert: { type: 'x' } });
        add({ ownerId: 'o2', source: 'settings', phoneNumberId: 'P2' });
        await wa.saveStatus('o1', { metaAccountAlert: undefined });
        expect(r.accountAlert).toBeNull();
        const err = jest.spyOn(console, 'error').mockImplementation(() => {});
        expect(await wa.saveStatus('o1', { metaPhoneNumberId: 'P2' })).toBe(false);
        expect(r.phoneNumberId).toBe('P1');
        err.mockRestore();
    });
});

describe('saveManualKeys', () => {
    const keys = (o) => ({ metaPhoneNumberId: ' 111 ', metaAccessToken: 'TOK-S', metaBusinessAccountId: 'WS', ...o });
    test('number and token: the account is created, source settings', async () => {
        const row = await wa.saveManualKeys('o1', keys());
        expect(row).toMatchObject({ ownerId: 'o1', source: 'settings', phoneNumberId: '111', accessToken: 'TOK-S', wabaId: 'WS' });
        expect(mockRows).toHaveLength(1);
    });
    test('the same number keeps its status, another number clears it', async () => {
        const r = add({ ownerId: 'o1', source: 'settings', phoneNumberId: '111', accessToken: 'OLD', wabaId: 'WS', verifiedName: 'Shop', tier: 'TIER_2K' });
        await wa.saveManualKeys('o1', keys({ metaAccessToken: 'NEW' }));
        expect(r).toMatchObject({ accessToken: 'NEW', verifiedName: 'Shop', tier: 'TIER_2K' });
        await wa.saveManualKeys('o1', keys({ metaPhoneNumberId: '222' }));
        expect(r).toMatchObject({ phoneNumberId: '222', verifiedName: null, tier: null });
    });
    test('keys equal to the sign-up account change nothing and keep source user', async () => {
        const r = add({ ownerId: 'o1', source: 'user', phoneNumberId: '111', accessToken: 'TOK-S', wabaId: 'WS' });
        await wa.saveManualKeys('o1', keys());
        expect(r.source).toBe('user');
    });
    test('all empty removes a manual account but not a Facebook sign-up; a part of the keys changes nothing', async () => {
        const empty = { metaPhoneNumberId: '', metaAccessToken: '', metaBusinessAccountId: '' };
        add({ ownerId: 'o1', source: 'settings', phoneNumberId: '111', accessToken: 'T' });
        expect(await wa.saveManualKeys('o1', empty)).toBeNull();
        expect(mockRows).toHaveLength(0);
        add({ ownerId: 'o1', source: 'user', phoneNumberId: '111', accessToken: 'T' });
        await wa.saveManualKeys('o1', empty);
        expect(mockRows).toHaveLength(1);
        await wa.saveManualKeys('o1', { metaPhoneNumberId: '999', metaAccessToken: '', metaBusinessAccountId: '' });
        expect(mockRows[0].phoneNumberId).toBe('111');
    });
});

describe('saveSignup', () => {
    test('saves the token, WABA, number and status as the account, and the business on the user', async () => {
        add({ ownerId: 'o1', source: 'settings', phoneNumberId: 'OLDP', accessToken: 'OLD', qualityRating: 'RED', accountAlert: { type: 'x' } });
        const saved = await wa.saveSignup('o1', { accessToken: 'TOK', wabaId: 'W1', businessId: 'B1', status: { metaPhoneNumberId: 'P1', metaTier: 'TIER_2K', metaDisplayPhoneNumber: '+91 1 2' } });
        expect(saved).toEqual({ id: 'o1', wabaId: 'W1', metaPhoneNumberId: 'P1', metaBusinessId: 'B1' });
        expect(mockRows).toHaveLength(1);
        expect(mockRows[0]).toMatchObject({ source: 'user', accessToken: 'TOK', wabaId: 'W1', phoneNumberId: 'P1', tier: 'TIER_2K', phoneDigits: '9112', qualityRating: null, accountAlert: null });
        expect(mockUsers.o1.save).toHaveBeenCalledWith({ fields: ['metaBusinessId'] });
    });
    test('a WABA, business or number the sign-up could not find keeps the old one; status starts from nothing', async () => {
        add({ ownerId: 'o1', source: 'user', phoneNumberId: 'KEEP', wabaId: 'KEEP-W', accessToken: 'OLD', tier: 'TIER_2K' });
        const saved = await wa.saveSignup('o1', { accessToken: 'TOK', wabaId: null, businessId: null, status: {} });
        expect(saved).toEqual({ id: 'o1', wabaId: 'KEEP-W', metaPhoneNumberId: 'KEEP', metaBusinessId: 'OLD-B' });
        expect(mockRows[0]).toMatchObject({ accessToken: 'TOK', phoneNumberId: 'KEEP', wabaId: 'KEEP-W', tier: null });
        expect(mockUsers.o1.save).not.toHaveBeenCalled();
    });
    test('a sign-up with a token and WABA but no number is stored without a number (migration 0010); unknown owner saves nothing', async () => {
        await wa.saveSignup('o1', { accessToken: 'TOK', wabaId: 'W9', status: {} });
        expect(mockRows[0]).toMatchObject({ source: 'user', phoneNumberId: null, wabaId: 'W9' });
        expect(await wa.saveSignup('gone', { accessToken: 'T', status: {} })).toBeNull();
    });
});

describe('disconnect', () => {
    test('removes the account and the Meta business; an unknown owner returns false', async () => {
        add({ ownerId: 'o1', source: 'user', phoneNumberId: 'P', accessToken: 'T' });
        expect(await wa.disconnect('o1')).toBe(true);
        expect(mockRows).toHaveLength(0);
        expect(mockUsers.o1.metaBusinessId).toBeNull();
        expect(await wa.disconnect('gone')).toBe(false);
    });
});
