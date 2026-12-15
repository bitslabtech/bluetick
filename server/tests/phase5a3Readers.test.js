/**
 * Database plan, Phase 5a.3: number status (tier, quality, name, display number) is read from
 * WhatsappAccounts only (the old User columns are gone). Checked on a real Postgres too.
 */
const mockAccountFind = jest.fn();
const mockUserFind = jest.fn();
jest.mock('../config/database', () => ({ sequelize: {} }));
jest.mock('../models/WhatsappAccount', () => ({ findOne: (...a) => mockAccountFind(...a) }));
jest.mock('../models/Settings', () => ({}));
jest.mock('../models/User', () => ({ findByPk: (...a) => mockUserFind(...a) }));

const wa = require('../services/whatsappAccounts');

beforeEach(() => { mockAccountFind.mockReset(); mockUserFind.mockReset(); });

const row = (o) => ({
    source: 'user', phoneNumberId: '111', wabaId: 'W1', displayPhoneNumber: '+91 98765 43210', verifiedName: 'Shop',
    nameStatus: 'APPROVED', qualityRating: 'GREEN', tier: 'TIER_2K', accountAlert: null, conversations24h: 5,
    conversationsFetchedAt: null, ...o,
});

test('a row gives the status in the User column names', async () => {
    mockAccountFind.mockResolvedValue(row());
    const s = await wa.statusOf('o1');
    expect(s).toMatchObject({
        hasAccount: true, hasToken: true, metaPhoneNumberId: '111', wabaId: 'W1', signupWabaId: 'W1',
        metaTier: 'TIER_2K', metaQualityRating: 'GREEN', metaVerifiedName: 'Shop', metaNameStatus: 'APPROVED',
        metaDisplayPhoneNumber: '+91 98765 43210', metaConversations24h: 5,
    });
    expect(mockUserFind).not.toHaveBeenCalled();
});

test('manual keys are not a Facebook sign-up: no signup WABA', async () => {
    mockAccountFind.mockResolvedValue(row({ source: 'settings', wabaId: 'W2' }));
    const s = await wa.statusOf('o1');
    expect(s.signupWabaId).toBeNull();
    expect(s.wabaId).toBe('W2');
});

test('no row: nothing connected, all null', async () => {
    mockAccountFind.mockResolvedValue(null);
    const s = await wa.statusOf('o1');
    expect(s).toMatchObject({ hasAccount: false, hasToken: false, signupWabaId: null, metaPhoneNumberId: null, metaTier: null });
    expect(mockUserFind).not.toHaveBeenCalled(); // the old User columns are gone
});

test('no owner id: null', async () => {
    expect(await wa.statusOf(null)).toBeNull();
});
