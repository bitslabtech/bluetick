// Link-preview tags (Facebook, X, WhatsApp): present, with a picture, escaped
jest.mock('../models/LandingPage', () => ({ getSettings: jest.fn() }));
jest.mock('../models/Blog', () => ({}));
jest.mock('../models/Plan', () => ({}));
jest.mock('../models/SystemConfig', () => ({}));
jest.mock('../models/User', () => ({}));
jest.mock('../models/Vcard', () => ({ findOne: jest.fn() }));
jest.mock('../services/accountPlan', () => ({ resolvePlanForUser: jest.fn() }));

const { _test } = require('../routes/seoRender');
const Vcard = require('../models/Vcard');
const { resolvePlanForUser } = require('../services/accountPlan');

const owner = { planStatus: 'Active' };
const card = (over = {}) => ({ slug: 'jo', name: 'Jo "J" <b>', designation: 'Dev', bio: 'Hi', profileImage: 'https://cdn.x/p.png', coverImage: '', seoTitle: '', seoDescription: '', password: null, owner, ...over });

describe('headTags', () => {
    test('falls back to the OneDash picture with size and large card', () => {
        const html = _test.headTags({ title: 'T', description: 'D', canonical: 'https://onedash.cloud/a', robots: 'index' });
        expect(html).toContain('og:image" content="https://onedash.cloud/og-default.png"');
        expect(html).toContain('og:image:width" content="1200"');
        expect(html).toContain('twitter:image" content="https://onedash.cloud/og-default.png"');
        expect(html).toContain('twitter:card" content="summary_large_image"');
    });
    test('uses the page picture when there is one', () => {
        const html = _test.headTags({ title: 'T', robots: 'index', image: 'https://cdn.x/a.png' });
        expect(html).toContain('og:image" content="https://cdn.x/a.png"');
        expect(html).not.toContain('og-default.png');
    });
});

describe('homeHead', () => {
    test('empty when Superadmin saved nothing', () => expect(_test.homeHead({ seo: {} })).toBe(''));
    test('uses social title/description and the saved picture, escaped', () => {
        const html = _test.homeHead({ seo: { title: 'A & B', description: 'd', socialTitle: 'S "$&"', ogImage: 'https://cdn.x/h.png' } });
        expect(html).toContain('<title>A &amp; B</title>');
        expect(html).toContain('og:title" content="S &quot;$&amp;&quot;"');
        expect(html).toContain('twitter:image" content="https://cdn.x/h.png"');
    });
    test.each([
        ['abc_DEF-1234567'],
        ['google-site-verification=abc_DEF-1234567'],
        ['<meta name="google-site-verification" content="abc_DEF-1234567" />'],
    ])('Google verification code pasted as %s', (saved) => {
        const html = _test.homeHead({ seo: { title: 'A', googleSiteVerification: saved } });
        expect(html).toContain('<meta name="google-site-verification" content="abc_DEF-1234567">');
    });
});

describe('vcardHead', () => {
    beforeEach(() => { Vcard.findOne.mockReset(); resolvePlanForUser.mockReset(); resolvePlanForUser.mockResolvedValue({ allowVcard: true }); });

    test('name, photo, profile type, square card, escaped', async () => {
        Vcard.findOne.mockResolvedValue(card());
        const html = await _test.vcardHead('jo');
        expect(html).toContain('og:type" content="profile"');
        expect(html).toContain('og:title" content="Jo &quot;J&quot; &lt;b&gt; - Digital Business Card"');
        expect(html).toContain('og:image" content="https://cdn.x/p.png"');
        expect(html).toContain('twitter:card" content="summary"');
        expect(html).toContain('canonical" href="https://onedash.cloud/vecards/jo"');
    });
    test('password-protected card shows only the name and the default picture', async () => {
        Vcard.findOne.mockResolvedValue(card({ password: 'x', bio: 'secret bio' }));
        const html = await _test.vcardHead('jo');
        expect(html).not.toContain('secret bio');
        expect(html).not.toContain('cdn.x/p.png');
        expect(html).toContain('og-default.png');
    });
    test('unknown card or plan without vCards is noindex', async () => {
        Vcard.findOne.mockResolvedValue(null);
        expect(await _test.vcardHead('zz')).toContain('noindex');
        Vcard.findOne.mockResolvedValue(card());
        resolvePlanForUser.mockResolvedValue({ allowVcard: false });
        const html = await _test.vcardHead('jo');
        expect(html).toContain('noindex');
        expect(html).not.toContain('cdn.x/p.png');
    });
});
