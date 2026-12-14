// Phase 5a step 2: saveStatus is the one function that writes a number's status
const mockFindByPk = jest.fn();
jest.mock('../models/User', () => ({ findByPk: (...a) => mockFindByPk(...a), addHook: jest.fn() }));
jest.mock('../models/Settings', () => ({ addHook: jest.fn() }));
jest.mock('../models/WhatsappAccount', () => ({}));

const { saveStatus } = (() => {
    const m = require('../services/whatsappAccounts');
    return m;
})();

const fakeUser = () => ({ set: jest.fn(), save: jest.fn().mockResolvedValue(undefined) });

beforeEach(() => mockFindByPk.mockReset());

test('saves only the status fields it was given, by name', async () => {
    const u = fakeUser(); mockFindByPk.mockResolvedValue(u);
    expect(await saveStatus('o1', { metaQualityRating: 'RED', metaTier: 'TIER_1K' })).toBe(true);
    expect(u.set).toHaveBeenCalledTimes(2);
    expect(u.save).toHaveBeenCalledWith({ fields: ['metaQualityRating', 'metaTier'] });
});

test('ignores fields that are not status (token, WABA, anything else)', async () => {
    const u = fakeUser(); mockFindByPk.mockResolvedValue(u);
    expect(await saveStatus('o1', { fbAccessToken: 'x', wabaId: 'w', plan: 'FREE' })).toBe(false);
    expect(mockFindByPk).not.toHaveBeenCalled();
    expect(await saveStatus('o1', { fbAccessToken: 'x', metaNameStatus: 'APPROVED' })).toBe(true);
    expect(u.save).toHaveBeenCalledWith({ fields: ['metaNameStatus'] });
});

test('undefined becomes null; no owner and unknown owner save nothing', async () => {
    const u = fakeUser(); mockFindByPk.mockResolvedValue(u);
    await saveStatus('o1', { metaAccountAlert: undefined });
    expect(u.set).toHaveBeenCalledWith('metaAccountAlert', null);
    expect(await saveStatus(null, { metaTier: 'x' })).toBe(false);
    mockFindByPk.mockResolvedValue(null);
    expect(await saveStatus('gone', { metaTier: 'x' })).toBe(false);
});
