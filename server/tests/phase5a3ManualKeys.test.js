// Phase 5a step 3: which manual WhatsApp keys a Settings save writes
jest.mock('../models/User', () => ({ addHook: jest.fn() }));
jest.mock('../models/Settings', () => ({ addHook: jest.fn() }));
jest.mock('../models/WhatsappAccount', () => ({}));
const { manualKeysPatch } = require('../services/whatsappAccounts');

const saved = { metaPhoneNumberId: 'P1', metaAccessToken: 'T1', metaBusinessAccountId: 'W1' };

test('number and token together are saved, whitespace removed', () => {
    expect(manualKeysPatch({}, { phoneNumberId: ' 123 456 ', accessToken: 'AB CD', wabaId: ' 9 ' }))
        .toEqual({ metaPhoneNumberId: '123456', metaAccessToken: 'ABCD', metaBusinessAccountId: '9' });
});

test('a masked (undefined) token keeps the saved one; a new number with it is saved', () => {
    expect(manualKeysPatch(saved, { phoneNumberId: 'P2', accessToken: undefined, wabaId: 'W1' }))
        .toEqual({ metaPhoneNumberId: 'P2', metaAccessToken: 'T1', metaBusinessAccountId: 'W1' });
});

test('all three empty disconnects the manual keys', () => {
    expect(manualKeysPatch(saved, { phoneNumberId: '', accessToken: '', wabaId: '' }))
        .toEqual({ metaPhoneNumberId: '', metaAccessToken: '', metaBusinessAccountId: '' });
});

test('a part of the keys is left as it was: no change returned', () => {
    expect(manualKeysPatch({}, { phoneNumberId: 'P', accessToken: '', wabaId: '' })).toBeNull();      // number only
    expect(manualKeysPatch({}, { phoneNumberId: '', accessToken: 'T', wabaId: '' })).toBeNull();      // token only
    expect(manualKeysPatch({}, { phoneNumberId: '', accessToken: '', wabaId: 'W' })).toBeNull();      // WABA only
    // clearing only the number of a complete set does not break the account
    expect(manualKeysPatch(saved, { phoneNumberId: '', accessToken: undefined, wabaId: 'W1' })).toBeNull();
});

test('nothing sent changes nothing; nothing saved and nothing sent is not a change either', () => {
    expect(manualKeysPatch(saved, {})).toEqual(saved);
    expect(manualKeysPatch({}, {})).toEqual({ metaPhoneNumberId: undefined, metaAccessToken: undefined, metaBusinessAccountId: undefined });
    expect(manualKeysPatch(null, undefined)).toEqual({ metaPhoneNumberId: undefined, metaAccessToken: undefined, metaBusinessAccountId: undefined });
});

test('a Facebook sign-up copy in Settings (WABA and number, no token) is never overwritten by a part', () => {
    const embedded = { metaPhoneNumberId: 'P9', metaAccessToken: null, metaBusinessAccountId: 'W9' };
    expect(manualKeysPatch(embedded, { phoneNumberId: 'P9', accessToken: undefined, wabaId: 'W9' })).toBeNull();
});
