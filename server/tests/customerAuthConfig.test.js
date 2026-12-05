/**
 * "Require login to checkout" only applies when customers have a working login method.
 * Models are stubbed; no database.
 */
const express = require('express');
const request = require('supertest');
const { publicCustomerAuthConfig, normalizeCustomerAuthConfig, usableMethods } = require('../utils/customerAuthConfig');

let mockStore = null;
jest.mock('../models/WaStore', () => ({ findOne: async () => mockStore }));
jest.mock('../models/StoreCustomer', () => ({}));
jest.mock('../models/WaOrder', () => ({}));
jest.mock('../models/Settings', () => ({}));
jest.mock('../services/outbound', () => ({}));
jest.mock('../utils/otpStore', () => ({ normalizePhone: (p) => String(p).replace(/\D/g, '') }));
jest.mock('../middleware/rateLimiter', () => ({ authLimiter: (req, res, next) => next() }));

const app = express();
app.use('/api/store-customer/:storeSlug', require('../routes/storeCustomerAuth'));

describe('publicCustomerAuthConfig', () => {
    test('no login method: accounts count as off and login is never required', () => {
        const out = publicCustomerAuthConfig({ enabled: true, methods: [], requireLoginForCheckout: true, allowGuestCheckout: false });
        expect(out).toEqual({ enabled: false, methods: [], allowGuestCheckout: true, requireLoginForCheckout: false, whatsappRequirement: 'optional' });
    });

    test('WhatsApp OTP without a template is not a usable method', () => {
        const out = publicCustomerAuthConfig({ enabled: true, methods: ['whatsapp_otp'], requireLoginForCheckout: true });
        expect(out.enabled).toBe(false);
        expect(out.requireLoginForCheckout).toBe(false);
        expect(out.allowGuestCheckout).toBe(true);
        const withTemplate = publicCustomerAuthConfig({ enabled: true, methods: ['whatsapp_otp'], otpTemplateName: 'otp', requireLoginForCheckout: true });
        expect(withTemplate).toMatchObject({ enabled: true, methods: ['whatsapp_otp'], requireLoginForCheckout: true, allowGuestCheckout: false });
    });

    test('accounts off: login never required even if the flag was left on', () => {
        const out = publicCustomerAuthConfig({ enabled: false, methods: ['email_password'], requireLoginForCheckout: true });
        expect(out).toMatchObject({ enabled: false, requireLoginForCheckout: false, allowGuestCheckout: true });
    });

    test('with a working method, either flag means login is required', () => {
        expect(publicCustomerAuthConfig({ enabled: true, methods: ['email_password'], requireLoginForCheckout: true }))
            .toMatchObject({ enabled: true, requireLoginForCheckout: true, allowGuestCheckout: false });
        expect(publicCustomerAuthConfig({ enabled: true, methods: ['email_password'], allowGuestCheckout: false }))
            .toMatchObject({ requireLoginForCheckout: true, allowGuestCheckout: false });
        expect(publicCustomerAuthConfig({ enabled: true, methods: ['email_password'] }))
            .toMatchObject({ requireLoginForCheckout: false, allowGuestCheckout: true });
    });

    test('missing config and missing methods fall back to the old defaults; secrets are not passed on', () => {
        expect(publicCustomerAuthConfig(null)).toMatchObject({ enabled: false, methods: ['email_password'] });
        expect(usableMethods({ enabled: true })).toEqual(['email_password']);
        const out = publicCustomerAuthConfig({ enabled: true, methods: ['email_password', 'bogus'], otpTemplateName: 'x', otpTemplateLanguage: 'en' });
        expect(out.methods).toEqual(['email_password']);
        expect(out).not.toHaveProperty('otpTemplateName');
    });
});

describe('normalizeCustomerAuthConfig (owner saves)', () => {
    test('no methods: require-login off, guest checkout on, other fields kept', () => {
        expect(normalizeCustomerAuthConfig({ enabled: true, methods: [], requireLoginForCheckout: true, allowGuestCheckout: false, whatsappRequirement: 'mandatory' }))
            .toEqual({ enabled: true, methods: [], requireLoginForCheckout: false, allowGuestCheckout: true, whatsappRequirement: 'mandatory' });
    });
    test('accounts off: same', () => {
        expect(normalizeCustomerAuthConfig({ enabled: false, methods: ['email_password'], requireLoginForCheckout: true }))
            .toMatchObject({ requireLoginForCheckout: false, allowGuestCheckout: true });
    });
    test('a valid setup is left alone', () => {
        const cfg = { enabled: true, methods: ['email_password'], requireLoginForCheckout: true, allowGuestCheckout: false };
        expect(normalizeCustomerAuthConfig(cfg)).toEqual(cfg);
    });
    test('non-objects pass through', () => {
        expect(normalizeCustomerAuthConfig(null)).toBeNull();
    });
});

test('storefront /config never requires login when no method works', async () => {
    mockStore = { id: 's1', name: 'S', customerAuthConfig: { enabled: true, methods: [], requireLoginForCheckout: true, allowGuestCheckout: false } };
    const res = await request(app).get('/api/store-customer/bee/config');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ enabled: false, methods: [], allowGuestCheckout: true, requireLoginForCheckout: false, whatsappRequirement: 'optional' });

    mockStore = { id: 's1', name: 'S', customerAuthConfig: { enabled: true, methods: ['email_password'], requireLoginForCheckout: true } };
    const ok = await request(app).get('/api/store-customer/bee/config');
    expect(ok.body).toMatchObject({ enabled: true, methods: ['email_password'], requireLoginForCheckout: true, allowGuestCheckout: false });
});
