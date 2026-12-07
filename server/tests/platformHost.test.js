/** Shared platform-domain check (#52): exact or true subdomain only. */
const { isPlatformHost, isPlatformOrigin } = require('../utils/platformHost');

test.each(['onedash.cloud', 'app.onedash.cloud', 'bluetick.cloud', 'localhost', 'localhost:5000', '10.0.0.4', 'x.sslip.io', 'my.vercel.app', ''])(
    'platform host: %s', (h) => expect(isPlatformHost(h)).toBe(true));

test.each(['onedash.cloud.attacker.com', 'evil-onedash.cloud', 'vercel.app.attacker.com', 'shop.railway.apparel.com', 'mystore.in'])(
    'not a platform host: %s', (h) => expect(isPlatformHost(h)).toBe(false));

test('origins: platform and configured ones only', () => {
    process.env.EXTRA_CORS_ORIGINS = 'https://partner.example';
    process.env.PLATFORM_DOMAIN = 'myapp.test';
    expect(isPlatformOrigin(undefined)).toBe(true);
    expect(isPlatformOrigin('https://app.onedash.cloud')).toBe(true);
    expect(isPlatformOrigin('https://staging.myapp.test')).toBe(true);
    expect(isPlatformOrigin('https://partner.example')).toBe(true);
    expect(isPlatformOrigin('https://evil.vercel.app')).toBe(false);
    expect(isPlatformOrigin('https://onedash.cloud.attacker.com')).toBe(false);
    expect(isPlatformOrigin('null')).toBe(false);
    delete process.env.EXTRA_CORS_ORIGINS;
    delete process.env.PLATFORM_DOMAIN;
});
