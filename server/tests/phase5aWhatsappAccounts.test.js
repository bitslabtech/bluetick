/**
 * Database plan, Phase 5a.1: the WhatsappAccounts copy rule (services/whatsappAccounts.js).
 * (The table, the start-up copy and the save hooks were checked on a real Postgres.)
 */
jest.mock('../config/database', () => ({ sequelize: {} }));
const { accountFromSources, differences } = require('../services/whatsappAccounts');

const fbUser = {
    fbAccessToken: 'TOK-U', metaPhoneNumberId: '222', wabaId: 'W2', metaDisplayPhoneNumber: '+91 98765 43210',
    metaVerifiedName: 'Shop', metaNameStatus: 'APPROVED', metaQualityRating: 'GREEN', metaTier: 'TIER_1K',
    metaAccountAlert: { type: 'x' }, metaConversations24h: 4, metaConversationsFetchedAt: new Date('2026-12-14T00:00:00Z'),
};

test('no number in either place: no account', () => {
    expect(accountFromSources({}, {})).toBeNull();
    expect(accountFromSources({ metaPhoneNumberId: '1' }, { metaPhoneNumberId: '2' })).toBeNull(); // numbers without tokens
});

test('manual keys win over the Facebook sign-up fields, as credentials.js does', () => {
    const a = accountFromSources(fbUser, { metaAccessToken: ' TOK-S​ ', metaPhoneNumberId: '111', metaBusinessAccountId: 'WS', webhookVerifyToken: 'v' });
    expect(a).toMatchObject({ source: 'settings', phoneNumberId: '111', wabaId: 'WS', accessToken: 'TOK-S', webhookVerifyToken: 'v' });
    // The User row describes another number: its status is not copied onto this one
    expect(a).toMatchObject({ displayPhoneNumber: null, verifiedName: null, qualityRating: null, conversations24h: null });
});

test('Facebook sign-up only: number, token and status from the User row', () => {
    const a = accountFromSources(fbUser, { metaAccessToken: '', metaPhoneNumberId: '' });
    expect(a).toMatchObject({
        source: 'user', phoneNumberId: '222', wabaId: 'W2', accessToken: 'TOK-U', displayPhoneNumber: '+91 98765 43210',
        phoneDigits: '919876543210', verifiedName: 'Shop', nameStatus: 'APPROVED', qualityRating: 'GREEN', tier: 'TIER_1K',
        accountAlert: { type: 'x' }, conversations24h: 4,
    });
});

test('manual keys for the same number keep the User row status', () => {
    const a = accountFromSources(fbUser, { metaAccessToken: 'TOK-S', metaPhoneNumberId: '222' });
    expect(a).toMatchObject({ source: 'settings', accessToken: 'TOK-S', verifiedName: 'Shop', phoneDigits: '919876543210' });
});

test('differences: dates by time, JSON by content, empty equals null', () => {
    const want = accountFromSources(fbUser, null);
    const row = { ...want, conversationsFetchedAt: '2026-12-14T00:00:00.000Z', accountAlert: { type: 'x' }, webhookVerifyToken: '' };
    expect(differences(row, want)).toEqual({});
    expect(differences({ ...row, qualityRating: 'RED' }, want)).toEqual({ qualityRating: 'GREEN' });
});
