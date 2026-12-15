// Phase 5a step 6b: the Settings and WhatsApp routes read the keys from the account table, not the old columns
const fs = require('fs');
const path = require('path');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

describe('routes/settings.js', () => {
    const src = read('routes/settings.js');
    test('no read of the keys from the Settings or User row', () => {
        expect(src).not.toMatch(/settings\??\.metaAccessToken/);
        expect(src).not.toMatch(/settings\??\.metaPhoneNumberId/);
        expect(src).not.toMatch(/settings\??\.metaBusinessAccountId/);
        expect(src).not.toMatch(/user\.fbAccessToken/);
    });
    test('the keys on file come from keysOf, and a save validates against them', () => {
        expect(src).toMatch(/const savedKeys = await keysOf\(req\.user\.id\)/);
        expect(src).toMatch(/manualKeysPatch\(savedKeys, manualKeys\)/);
    });
});

describe('routes/whatsappAuth.js', () => {
    const src = read('routes/whatsappAuth.js');
    test('status, register-phone and quality-insights use the account row', () => {
        expect(src).not.toMatch(/settings\??\.metaAccessToken/);
        expect(src).not.toMatch(/user\.fbAccessToken/);
        expect((src.match(/await accountOf\(req\.user\.id\)/g) || []).length).toBe(3);
    });
    test('heal-settings only reports what the account on file is missing (nothing is copied between tables any more)', () => {
        expect(src).not.toMatch(/syncOwner/);
        expect(src).toMatch(/const now = await keysOf\(user\.id\)/);
    });
});
