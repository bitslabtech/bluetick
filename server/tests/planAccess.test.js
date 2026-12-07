/**
 * One shared plan-usability rule (#32): the developer API (and the in-app key screen that
 * governs it) agree, and trials are refused from the API while still allowed in the app.
 */
const { apiAccess, appRequiresCheckout } = require('../services/planAccess');

const withApi = { allowApiAccess: true };
const noApi = { allowApiAccess: false };

describe('apiAccess (developer API / key management)', () => {
    test('active paid plan with API → allowed', () => {
        expect(apiAccess({ plan: withApi, planStatus: 'Active', isExpired: false }).ok).toBe(true);
    });
    test('no plan → refused PLAN_NO_API_ACCESS', () => {
        const r = apiAccess({ plan: null, planStatus: 'Active', isExpired: false });
        expect(r.ok).toBe(false); expect(r.code).toBe('PLAN_NO_API_ACCESS'); expect(r.status).toBe(403);
    });
    test('plan without API flag → refused PLAN_NO_API_ACCESS', () => {
        expect(apiAccess({ plan: noApi, planStatus: 'Active', isExpired: false }).code).toBe('PLAN_NO_API_ACCESS');
    });
    test('TRIAL is refused from the API (locked decision)', () => {
        const r = apiAccess({ plan: withApi, planStatus: 'Trial', isExpired: false });
        expect(r.ok).toBe(false); expect(r.code).toBe('PLAN_INACTIVE');
    });
    test('Pending is refused', () => {
        expect(apiAccess({ plan: withApi, planStatus: 'Pending', isExpired: false }).code).toBe('PLAN_INACTIVE');
    });
    test('expired active plan → refused PLAN_EXPIRED with expiredAt', () => {
        const when = new Date('2026-01-01');
        const r = apiAccess({ plan: withApi, planStatus: 'Active', isExpired: true, planExpiry: when });
        expect(r.ok).toBe(false); expect(r.code).toBe('PLAN_EXPIRED'); expect(r.expiredAt).toBe(when);
    });
    test('status is checked before expiry (trial beats expiry message)', () => {
        expect(apiAccess({ plan: withApi, planStatus: 'Trial', isExpired: true }).code).toBe('PLAN_INACTIVE');
    });
});

describe('appRequiresCheckout (in-app wall)', () => {
    test('platform admin never walled', () => {
        expect(appRequiresCheckout({ isUnpaid: true, planStatus: 'Expired' }, { isAdmin: true })).toBe(false);
    });
    test('trial is NOT walled in the app', () => {
        expect(appRequiresCheckout({ isUnpaid: true, planStatus: 'Trial' }, { isAdmin: false })).toBe(false);
    });
    test('unpaid non-trial IS walled', () => {
        expect(appRequiresCheckout({ isUnpaid: true, planStatus: 'Expired' }, { isAdmin: false })).toBe(true);
    });
    test('paid active is not walled', () => {
        expect(appRequiresCheckout({ isUnpaid: false, planStatus: 'Active' }, { isAdmin: false })).toBe(false);
    });
});
