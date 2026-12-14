// Phase 5a step 5: the WhatsApp fields the API sends are built from the account table
const mockRow = jest.fn();
const mockUser = jest.fn();
jest.mock('../models/User', () => ({ findByPk: (...a) => mockUser(...a), addHook: jest.fn() }));
jest.mock('../models/Settings', () => ({ addHook: jest.fn() }));
jest.mock('../models/WhatsappAccount', () => ({ findOne: (...a) => mockRow(...a) }));
const { userFieldsOf, settingsKeysOf } = require('../services/whatsappAccounts');
const mask = (t) => '••••••••' + t.slice(-4);

beforeEach(() => { mockRow.mockReset(); mockUser.mockReset(); });

test('sign-up row: the sign-up WABA, number and status', async () => {
    mockRow.mockResolvedValue({ source: 'user', phoneNumberId: 'P1', wabaId: 'W1', displayPhoneNumber: '+91 1', verifiedName: 'Shop', nameStatus: 'APPROVED', qualityRating: 'GREEN', tier: 'TIER_2K', accountAlert: null, conversations24h: 4, conversationsFetchedAt: null });
    expect(await userFieldsOf('o1')).toEqual({
        wabaId: 'W1', metaPhoneNumberId: 'P1', metaDisplayPhoneNumber: '+91 1', metaQualityRating: 'GREEN', metaTier: 'TIER_2K',
        metaVerifiedName: 'Shop', metaNameStatus: 'APPROVED', metaAccountAlert: null, metaConversations24h: 4, metaConversationsFetchedAt: null,
    });
});

test('manual-keys row: no sign-up WABA, the number is the account number', async () => {
    mockRow.mockResolvedValue({ source: 'settings', phoneNumberId: 'P2', wabaId: 'WM', qualityRating: 'YELLOW' });
    expect(await userFieldsOf('o1')).toMatchObject({ wabaId: null, metaPhoneNumberId: 'P2', metaQualityRating: 'YELLOW', metaTier: null });
});

test('no row: the User row is used, and an owner with nothing gets nulls', async () => {
    mockRow.mockResolvedValue(null);
    mockUser.mockResolvedValue({ fbAccessToken: 'T', wabaId: 'WU', metaPhoneNumberId: null, metaTier: 'TIER_250' });
    expect(await userFieldsOf('o1')).toMatchObject({ wabaId: 'WU', metaPhoneNumberId: null, metaTier: 'TIER_250' });
    mockUser.mockResolvedValue(null);
    expect(await userFieldsOf('gone')).toEqual({});
});

test('Settings keys come from the row, token masked by the caller; no row leaves them to the caller', async () => {
    mockRow.mockResolvedValue({ phoneNumberId: 'P1', wabaId: null, accessToken: 'ABCDEFGH1234' });
    expect(await settingsKeysOf('o1', mask)).toEqual({ metaPhoneNumberId: 'P1', metaBusinessAccountId: '', metaAccessToken: '••••••••1234' });
    mockRow.mockResolvedValue({ phoneNumberId: null, wabaId: 'W', accessToken: 'TOK-LONG-1234' });
    expect(await settingsKeysOf('o1', mask)).toMatchObject({ metaPhoneNumberId: '', metaBusinessAccountId: 'W' });
    mockRow.mockResolvedValue(null);
    expect(await settingsKeysOf('o1', mask)).toEqual({});
});
