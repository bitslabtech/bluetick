const path = require('path');
const fs = require('fs');
const { clean, DEFAULTS, isSplashUpload } = require('../utils/splashScreen');

describe('splash screen settings', () => {
    test('nothing saved gives the defaults (splash off)', () => {
        expect(clean(null)).toEqual({ ...DEFAULTS });
        expect(clean(undefined).enabled).toBe(false);
        expect(clean([]).animation).toBe('fly-reveal');
    });

    test('keeps good values', () => {
        const s = clean({
            enabled: true, showOnDashboard: false, showOnLanding: true, frequency: 'always',
            logoUrl: '/uploads/splash/logo.png', logoSize: 100, text: '  OneDash  ', textColor: '#FFF',
            backgroundType: 'gradient', backgroundColor: '#000000', backgroundColor2: '#123abc',
            logoEffect: 'shimmer', animation: 'curtain', speed: 'fast', duration: 2.25, showProgress: true,
        });
        expect(s).toEqual({
            enabled: true, showOnDashboard: false, showOnLanding: true, frequency: 'always',
            logoUrl: '/uploads/splash/logo.png', logoSize: 100, text: 'OneDash', textColor: '#FFF',
            backgroundType: 'gradient', backgroundColor: '#000000', backgroundColor2: '#123abc',
            logoEffect: 'shimmer', animation: 'curtain', speed: 'fast', duration: 2.3, showProgress: true,
        });
    });

    test('bad values fall back to the defaults, unknown keys are dropped', () => {
        const s = clean({
            enabled: 'yes', animation: 'explode', speed: 'warp', backgroundColor: 'red;}body{display:none',
            logoUrl: 'javascript:alert(1)', logoSize: 9999, duration: -4, text: 'x'.repeat(200), evil: 1,
        });
        expect(s.enabled).toBe(false);
        expect(s.animation).toBe(DEFAULTS.animation);
        expect(s.speed).toBe(DEFAULTS.speed);
        expect(s.backgroundColor).toBe(DEFAULTS.backgroundColor);
        expect(s.logoUrl).toBe('');
        expect(s.logoSize).toBe(240);
        expect(s.duration).toBe(0.3);
        expect(s.text).toHaveLength(80);
        expect(s).not.toHaveProperty('evil');
        // removed effects fall back to the default
        expect(clean({ logoEffect: 'spin' }).logoEffect).toBe(DEFAULTS.logoEffect);
        expect(clean({ logoEffect: 'bounce' }).logoEffect).toBe(DEFAULTS.logoEffect);
        for (const e of ['shimmer', 'ripple', 'fill', 'spinner']) expect(clean({ logoEffect: e }).logoEffect).toBe(e);
        expect(clean({ logoUrl: 'data:image/png;base64,AAAA' }).logoUrl).toBe('');
        expect(clean({ logoUrl: 'https://cdn.example.com/a.png' }).logoUrl).toBe('https://cdn.example.com/a.png');
    });

    test('migration 0022 adds the column and expected-schema.txt has it', () => {
        const dir = path.join(__dirname, '..', 'migrations');
        const m = require(path.join(dir, '0022-landing-splash-screen.js'));
        expect(typeof m.up).toBe('function');
        expect(typeof m.down).toBe('function');
        const expected = fs.readFileSync(path.join(dir, 'expected-schema.txt'), 'utf8');
        expect(expected).toMatch(/^column LandingPages\.splashScreen json$/m);
        expect(require('../models/LandingPage').rawAttributes.splashScreen).toBeDefined();
    });

    test('animations: new exits kept, removed fade and zoom fall back to the default', () => {
        for (const a of ['fly-reveal', 'circle-reveal', 'slide-up', 'curtain', 'iris-close', 'diagonal-wipe', 'blinds']) {
            expect(clean({ animation: a }).animation).toBe(a);
        }
        expect(clean({ animation: 'fade' }).animation).toBe(DEFAULTS.animation);
        expect(clean({ animation: 'zoom-out' }).animation).toBe(DEFAULTS.animation);
    });

    test('only splash uploads count as deletable', () => {
        expect(isSplashUpload('https://cdn.onedash.cloud/users/abc/splash/171_x1_logo.webp')).toBe(true);
        expect(isSplashUpload('https://api.onedash.cloud/uploads/users/abc/splash/logo.png?v=2')).toBe(true);
        expect(isSplashUpload('https://cdn.onedash.cloud/users/abc/hero/logo.png')).toBe(false);
        expect(isSplashUpload('https://cdn.onedash.cloud/users/abc/splash/')).toBe(false);
        expect(isSplashUpload('/uploads/users/abc/splash/../settings/logo.png')).toBe(false);
        expect(isSplashUpload('')).toBe(false);
        expect(isSplashUpload(null)).toBe(false);
    });
});
