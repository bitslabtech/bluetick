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

test('a Facebook sign-up with a token and a WABA but no number yet still gets a row (migration 0010)', () => {
    const a = accountFromSources({ fbAccessToken: 'TOK-U', wabaId: 'W9' }, {});
    expect(a).toMatchObject({ source: 'user', phoneNumberId: null, wabaId: 'W9', accessToken: 'TOK-U' });
    // manual token and WABA without a number, nothing else
    expect(accountFromSources({}, { metaAccessToken: 'TOK-S', metaBusinessAccountId: 'WS' })).toMatchObject({ source: 'settings', phoneNumberId: null, wabaId: 'WS' });
    // a token alone, or a WABA alone, is still nothing
    expect(accountFromSources({ fbAccessToken: 'TOK-U' }, {})).toBeNull();
    expect(accountFromSources({ wabaId: 'W9' }, { metaBusinessAccountId: 'WS' })).toBeNull();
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

test('the Settings copy a Facebook sign-up leaves is the sign-up: source stays user, with the sign-up WABA', () => {
    const a = accountFromSources(fbUser, { metaAccessToken: 'TOK-U', metaPhoneNumberId: '222', metaBusinessAccountId: 'W2' });
    expect(a).toMatchObject({ source: 'user', phoneNumberId: '222', wabaId: 'W2', accessToken: 'TOK-U', verifiedName: 'Shop' });
    // same token and number, no WABA in Settings: the sign-up's WABA
    expect(accountFromSources(fbUser, { metaAccessToken: 'TOK-U', metaPhoneNumberId: '222' })).toMatchObject({ source: 'user', wabaId: 'W2' });
    // the same number with other keys typed in Settings is a manual setup
    expect(accountFromSources(fbUser, { metaAccessToken: 'TOK-S', metaPhoneNumberId: '222', metaBusinessAccountId: 'WS' })).toMatchObject({ source: 'settings', wabaId: 'WS' });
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
