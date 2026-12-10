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

describe('apiAccess messages say what to do', () => {
    const pro = { name: 'PRO', allowApiAccess: true };
    test('trial: buy the plan', () => {
        const r = apiAccess({ plan: pro, planStatus: 'Trial', isExpired: false });
        expect(r).toMatchObject({ action: 'buy', planName: 'PRO', error: "API access isn't part of the free trial. Buy the PRO plan to use the API and webhooks." });
    });
    test('plan without the API: upgrade', () => {
        const r = apiAccess({ plan: { name: 'Starter', allowApiAccess: false }, planStatus: 'Active', isExpired: false });
        expect(r).toMatchObject({ action: 'upgrade', error: "Your Starter plan doesn't include the API. Upgrade to a plan with API access to use the API and webhooks." });
        expect(apiAccess({ plan: null }).error).toMatch(/no plan with API access/);
    });
    test('expired or not active: renew', () => {
        expect(apiAccess({ plan: pro, planStatus: 'Active', isExpired: true })).toMatchObject({ action: 'renew', error: 'Your PRO plan has expired. Renew it to use the API and webhooks.' });
        expect(apiAccess({ plan: pro, planStatus: 'Expired', isExpired: false }).error).toMatch(/has expired/);
        expect(apiAccess({ plan: pro, planStatus: 'Pending', isExpired: false }).error).toBe("Your PRO plan isn't active. Renew it to use the API and webhooks.");
    });
    test('no message mentions contacting support or a raw status', () => {
        for (const st of ['Trial', 'Pending', 'Expired']) expect(apiAccess({ plan: pro, planStatus: st }).error).not.toMatch(/contact support|currently/);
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
