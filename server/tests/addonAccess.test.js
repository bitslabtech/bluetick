// Add-on entitlement, renewal window, period extension, order completion and paid-order recovery.
jest.mock('../models/Addon', () => ({ findOne: jest.fn(), findByPk: jest.fn() }));
jest.mock('../models/UserAddon', () => ({ findOne: jest.fn(), create: jest.fn(), findAll: jest.fn(), update: jest.fn() }));
jest.mock('../models/User', () => ({ findByPk: jest.fn() }));
jest.mock('../models/Plan', () => ({ findOne: jest.fn(), findByPk: jest.fn(), findAll: jest.fn() }));
jest.mock('../models/Transaction', () => ({ update: jest.fn(), findAll: jest.fn() }));
jest.mock('../services/PaymentService', () => ({ isOrderPaid: jest.fn() }));
jest.mock('../services/InvoiceService', () => ({ generateAndDeliverInvoice: jest.fn() }));
jest.mock('../services/systemMessenger', () => ({ sendAdminAlert: jest.fn() }));

const Addon = require('../models/Addon');
const UserAddon = require('../models/UserAddon');
const User = require('../models/User');
const Plan = require('../models/Plan');
const Transaction = require('../models/Transaction');
const PaymentService = require('../services/PaymentService');
const { getAddonAccess, canBuy, grantPeriod } = require('../utils/addonAccess');
const { completeAddonOrder, reconcilePendingAddonOrders } = require('../services/addonOrders');

const DAY = 86400000;
const addon = { id: 'a1', module_key: 'ai_bot', name: 'AI Bot', isActive: true, isRecurring: true, recurringInterval: 'month' };
const row = (over) => ({ status: 'active', currentPeriodEnd: new Date(Date.now() + 30 * DAY), config: {}, save: jest.fn(), ...over });

beforeEach(() => {
    jest.clearAllMocks();
    User.findByPk.mockResolvedValue({ id: 'u1', plan: 'Starter', planId: null, planStatus: 'Active', planExpiry: new Date(Date.now() + 10 * DAY) });
    Plan.findByPk.mockResolvedValue(null);
    // getAccountPlan resolves the plan by name via findAll when planId is null.
    Plan.findAll.mockResolvedValue([{ id: 'pl-starter', name: 'Starter', includedAddons: [], aliases: [] }]);
});

describe('getAddonAccess', () => {
    test('a bought, unexpired add-on is active, even when hidden from sale', async () => {
        UserAddon.findOne.mockResolvedValue(row());
        const a = await getAddonAccess('u1', { ...addon, isActive: false });
        expect(a).toMatchObject({ active: true, source: 'purchase' });
    });

    test('an add-on included in a live trial plan is active with no row at all', async () => {
        UserAddon.findOne.mockResolvedValue(null);
        const trialEnd = new Date(Date.now() + 5 * DAY);
        User.findByPk.mockResolvedValue({ plan: 'Pro', planId: null, planStatus: 'Trial', planExpiry: trialEnd });
        Plan.findAll.mockResolvedValue([{ id: 'pl-pro', name: 'Pro', includedAddons: ['ai_bot'], aliases: [] }]);
        const a = await getAddonAccess('u1', addon);
        expect(a).toMatchObject({ active: true, source: 'plan', endsAt: trialEnd });
    });

    test('plan-included access ends with the plan, and an "included" settings row never grants it', async () => {
        UserAddon.findOne.mockResolvedValue(row({ status: 'included', currentPeriodEnd: null }));
        User.findByPk.mockResolvedValue({ plan: 'Pro', planId: null, planStatus: 'Active', planExpiry: new Date(Date.now() - DAY) });
        Plan.findAll.mockResolvedValue([{ id: 'pl-pro', name: 'Pro', includedAddons: ['ai_bot'], aliases: [] }]);
        expect((await getAddonAccess('u1', addon)).active).toBe(false);
    });

    test('an expired purchase is not active', async () => {
        UserAddon.findOne.mockResolvedValue(row({ currentPeriodEnd: new Date(Date.now() - DAY) }));
        expect((await getAddonAccess('u1', addon)).active).toBe(false);
    });
});

describe('canBuy (renewal window)', () => {
    const access = (end, extra = {}) => ({ addon, userAddon: row({ currentPeriodEnd: end }), active: true, source: 'purchase', ...extra });

    test('refused more than 14 days before the end', () => {
        const r = canBuy(access(new Date(Date.now() + 20 * DAY)));
        expect(r).toMatchObject({ ok: false, code: 'RENEW_NOT_OPEN' });
    });
    test('allowed in the last 14 days', () => {
        expect(canBuy(access(new Date(Date.now() + 13 * DAY))).ok).toBe(true);
    });
    test('refused while included in the plan', () => {
        expect(canBuy({ addon, userAddon: null, active: true, source: 'plan' })).toMatchObject({ ok: false, status: 400 });
    });
    test('a hidden add-on can be renewed by a past buyer but not bought by someone new', () => {
        const hidden = { ...addon, isActive: false };
        expect(canBuy({ addon: hidden, userAddon: row({ status: 'expired' }), active: false }).ok).toBe(true);
        expect(canBuy({ addon: hidden, userAddon: null, active: false })).toMatchObject({ ok: false, status: 404 });
    });
});

describe('grantPeriod', () => {
    test('early renewal adds the month after the current end date', async () => {
        const end = new Date('2027-01-20T10:00:00Z');
        jest.useFakeTimers().setSystemTime(new Date('2027-01-10T10:00:00Z'));
        const existing = row({ currentPeriodEnd: end });
        UserAddon.findOne.mockResolvedValue(existing);
        await grantPeriod('u1', addon);
        expect(existing.currentPeriodEnd.toISOString()).toBe('2027-02-20T10:00:00.000Z');
        jest.useRealTimers();
    });

    test('after expiry the new period starts now', async () => {
        const existing = row({ status: 'expired', currentPeriodEnd: new Date(Date.now() - 5 * DAY) });
        UserAddon.findOne.mockResolvedValue(existing);
        await grantPeriod('u1', addon);
        expect(existing.status).toBe('active');
        expect(existing.currentPeriodEnd.getTime()).toBeGreaterThan(Date.now() + 27 * DAY);
    });
});

describe('completeAddonOrder', () => {
    const order = () => ({ id: 't1', userId: 'u1', itemRef: 'addon:a1', update: jest.fn(async function (v) { return { id: 't1', ...v }; }) });

    test('activates once; a second caller gets "already"', async () => {
        Addon.findByPk.mockResolvedValue(addon);
        UserAddon.findOne.mockResolvedValue(null);
        Transaction.update.mockResolvedValueOnce([1]).mockResolvedValueOnce([0]);
        expect(await completeAddonOrder(order())).toMatchObject({ done: true });
        expect(UserAddon.create).toHaveBeenCalledTimes(1);
        expect(await completeAddonOrder(order())).toEqual({ already: true });
        expect(UserAddon.create).toHaveBeenCalledTimes(1);
    });

    test('puts the order back to FAILED if activation throws, so recovery can retry', async () => {
        Addon.findByPk.mockResolvedValue(null);
        Transaction.update.mockResolvedValue([1]);
        await expect(completeAddonOrder(order())).rejects.toThrow();
        expect(Transaction.update).toHaveBeenLastCalledWith({ status: 'FAILED' }, { where: { id: 't1', status: 'PROCESSING' } });
    });
});

test('recovery completes only orders the gateway says are paid', async () => {
    const mk = (id) => ({ id, userId: 'u1', itemRef: 'addon:a1', paymentGateway: 'razorpay', transactionReference: `order_${id}`, update: jest.fn(async (v) => ({ id, ...v })) });
    Transaction.findAll.mockResolvedValue([mk('paid'), mk('unpaid')]);
    PaymentService.isOrderPaid.mockImplementation(async (g, ref) => ref === 'order_paid');
    Transaction.update.mockResolvedValue([1]);
    Addon.findByPk.mockResolvedValue(addon);
    UserAddon.findOne.mockResolvedValue(null);
    const r = await reconcilePendingAddonOrders();
    expect(r).toEqual({ checked: 2, completed: 1 });
});
