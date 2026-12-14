/**
 * Database plan, Phase 5a.3 part 1: number status (tier, quality, name, display number) is read from
 * WhatsappAccounts, with the User columns as the fallback for owners without a row (a partial Facebook
 * sign-up has a token and a WABA but no number yet). Checked on a real Postgres too.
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

test('no row: the User columns answer, with a partial sign-up counted as having a token', async () => {
    mockAccountFind.mockResolvedValue(null);
    mockUserFind.mockResolvedValue({ id: 'o1', fbAccessToken: 'tok', wabaId: 'W3', metaPhoneNumberId: null, metaTier: null });
    const s = await wa.statusOf('o1');
    expect(s).toMatchObject({ hasAccount: false, hasToken: true, signupWabaId: 'W3', metaPhoneNumberId: null });
});

test('a User row the caller already loaded is used without another query', async () => {
    mockAccountFind.mockResolvedValue(null);
    const s = await wa.statusOf('o1', { id: 'o1', fbAccessToken: null, wabaId: null, metaPhoneNumberId: 'P9', metaTier: 'TIER_250' });
    expect(s.metaPhoneNumberId).toBe('P9');
    expect(s.metaTier).toBe('TIER_250');
    expect(mockUserFind).not.toHaveBeenCalled();
});

test('unknown owner: null', async () => {
    mockAccountFind.mockResolvedValue(null);
    mockUserFind.mockResolvedValue(null);
    expect(await wa.statusOf('nobody')).toBeNull();
    expect(await wa.statusOf(null)).toBeNull();
});
