// Phase 5a step 4: saveSignup, disconnect and clearManualKeys (the sign-up and disconnect writes)
const mockUserFind = jest.fn();
const mockSettingsRow = {};
jest.mock('../models/User', () => ({ findByPk: (...a) => mockUserFind(...a), addHook: jest.fn() }));
jest.mock('../models/Settings', () => ({ addHook: jest.fn(), findOne: jest.fn() }));
jest.mock('../models/WhatsappAccount', () => ({}));
jest.mock('../utils/findOrCreateRow', () => ({ findOrCreateRow: jest.fn(async () => [mockSettingsRow, false]) }));
const Settings = require('../models/Settings');
const { saveSignup, disconnect, clearManualKeys } = require('../services/whatsappAccounts');

const fakeUser = (x = {}) => {
    const u = { id: 'o1', wabaId: 'OLD-W', metaBusinessId: 'OLD-B', set(o) { Object.assign(this, o); }, save: jest.fn().mockResolvedValue(undefined), ...x };
    return u;
};
beforeEach(() => { jest.clearAllMocks(); for (const k of Object.keys(mockSettingsRow)) delete mockSettingsRow[k]; mockSettingsRow.save = jest.fn().mockResolvedValue(undefined); });

test('a sign-up saves the token, WABA, business and status, and copies token, number and WABA to Settings', async () => {
    const u = fakeUser({ metaQualityRating: 'RED', metaAccountAlert: { type: 'x' } }); mockUserFind.mockResolvedValue(u);
    const saved = await saveSignup('o1', { accessToken: 'TOK', wabaId: 'W1', businessId: 'B1', status: { metaPhoneNumberId: 'P1', metaTier: 'TIER_2K' } });
    expect(saved).toBe(u);
    expect(u).toMatchObject({ fbAccessToken: 'TOK', wabaId: 'W1', metaBusinessId: 'B1', metaPhoneNumberId: 'P1', metaTier: 'TIER_2K', metaQualityRating: null, metaAccountAlert: null });
    expect(mockSettingsRow).toMatchObject({ metaAccessToken: 'TOK', metaPhoneNumberId: 'P1', metaBusinessAccountId: 'W1' });
});

test('a WABA or business the sign-up could not find keeps the old one; no number leaves the Settings number alone', async () => {
    const u = fakeUser(); mockUserFind.mockResolvedValue(u);
    mockSettingsRow.metaPhoneNumberId = 'KEEP'; mockSettingsRow.metaBusinessAccountId = 'KEEP-W';
    await saveSignup('o1', { accessToken: 'TOK', wabaId: null, businessId: null, status: {} });
    expect(u).toMatchObject({ wabaId: 'OLD-W', metaBusinessId: 'OLD-B', metaPhoneNumberId: null });
    expect(mockSettingsRow).toMatchObject({ metaAccessToken: 'TOK', metaPhoneNumberId: 'KEEP', metaBusinessAccountId: 'KEEP-W' });
});

test('a failed Settings copy is logged and the sign-up still succeeds; an unknown owner saves nothing', async () => {
    const u = fakeUser(); mockUserFind.mockResolvedValue(u);
    mockSettingsRow.save = jest.fn().mockRejectedValue(new Error('too long'));
    const err = jest.spyOn(console, 'error').mockImplementation(() => {});
    expect(await saveSignup('o1', { accessToken: 'TOK', wabaId: 'W', status: {} })).toBe(u);
    expect(err).toHaveBeenCalled(); err.mockRestore();
    mockUserFind.mockResolvedValue(null);
    expect(await saveSignup('gone', { accessToken: 'T', status: {} })).toBeNull();
});

test('disconnect clears the sign-up fields and the status; the manual keys are cleared separately', async () => {
    const u = fakeUser({ fbAccessToken: 'T', metaPhoneNumberId: 'P', metaTier: 'TIER_2K', metaAccountAlert: { type: 'x' } }); mockUserFind.mockResolvedValue(u);
    expect(await disconnect('o1')).toBe(true);
    expect(u).toMatchObject({ fbAccessToken: null, wabaId: null, metaBusinessId: null, metaPhoneNumberId: null, metaTier: null, metaAccountAlert: null });
    mockUserFind.mockResolvedValue(null);
    expect(await disconnect('gone')).toBe(false);

    const row = { metaAccessToken: 'T', metaPhoneNumberId: 'P', metaBusinessAccountId: 'W', save: jest.fn() };
    Settings.findOne.mockResolvedValue(row);
    expect(await clearManualKeys('o1')).toBe(true);
    expect(row).toMatchObject({ metaAccessToken: '', metaPhoneNumberId: '', metaBusinessAccountId: '' });
    Settings.findOne.mockResolvedValue(null);
    expect(await clearManualKeys('o1')).toBe(false);
});
