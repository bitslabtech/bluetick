/**
 * getAccountPlan (services/accountPlan.js) — stage 2 plan resolution:
 * owner inheritance for team members, id-first with name fallback, and the
 * no-Free-plan unpaid/expired state. Models stubbed; no database.
 */
jest.mock('../models/User', () => ({ findByPk: jest.fn() }));
jest.mock('../models/Plan', () => ({ findByPk: jest.fn(), findAll: jest.fn(async () => []) }));

const User = require('../models/User');
const Plan = require('../models/Plan');
const { getAccountPlan } = require('../services/accountPlan');

const PRO = { id: 'p-pro', name: 'Pro', aliases: [], isInternal: false, includedAddons: ['ai'] };
const CRM = { id: 'p-crm', name: 'System CRM', aliases: [], isInternal: true };

beforeEach(() => {
    jest.clearAllMocks();
    Plan.findByPk.mockResolvedValue(null);
    Plan.findAll.mockResolvedValue([PRO, CRM]);
});

test('resolves a solo account by planId (rename-safe)', async () => {
    Plan.findByPk.mockResolvedValue(PRO);
    const user = { id: 'u1', planId: 'p-pro', plan: 'WHATEVER', planStatus: 'Active', planExpiry: null };
    const acct = await getAccountPlan(user);
    expect(Plan.findByPk).toHaveBeenCalledWith('p-pro');
    expect(acct.plan).toBe(PRO);
    expect(acct.isUnpaid).toBe(false);
    expect(acct.isInternal).toBe(false);
});

test('falls back to the name when planId is null', async () => {
    const user = { id: 'u1', planId: null, plan: 'Pro', planStatus: 'Active', planExpiry: null };
    const acct = await getAccountPlan(user);
    expect(acct.plan).toBe(PRO);
    expect(acct.planId).toBe('p-pro');
});

test('a team member inherits the owner\'s plan and status', async () => {
    const owner = { id: 'owner', planId: 'p-pro', plan: 'Pro', planStatus: 'Active', planExpiry: null };
    const member = { id: 'm', parentUserId: 'owner', planId: null, plan: 'Free', planStatus: 'Expired', planExpiry: new Date('2020-01-01') };
    User.findByPk.mockImplementation(async (id) => (id === 'owner' ? owner : null));
    Plan.findByPk.mockResolvedValue(PRO);
    const acct = await getAccountPlan(member);
    expect(acct.subject).toBe(owner);
    expect(acct.plan).toBe(PRO);
    expect(acct.planStatus).toBe('Active');
    expect(acct.isUnpaid).toBe(false);
});

test('the "Free" sentinel resolves to no plan (unpaid, no Free tier)', async () => {
    const user = { id: 'u1', planId: null, plan: 'Free', planStatus: 'Active', planExpiry: null };
    const acct = await getAccountPlan(user);
    expect(acct.plan).toBeNull();
    expect(acct.isUnpaid).toBe(true);
});

test('a past expiry date is unpaid even with a plan', async () => {
    Plan.findByPk.mockResolvedValue(PRO);
    const user = { id: 'u1', planId: 'p-pro', plan: 'Pro', planStatus: 'Active', planExpiry: new Date('2020-01-01') };
    const acct = await getAccountPlan(user);
    expect(acct.plan).toBe(PRO);
    expect(acct.isExpired).toBe(true);
    expect(acct.isUnpaid).toBe(true);
});

test('flags an internal plan', async () => {
    Plan.findByPk.mockResolvedValue(CRM);
    const user = { id: 'u1', planId: 'p-crm', plan: 'System CRM', planStatus: 'Active', planExpiry: null };
    const acct = await getAccountPlan(user);
    expect(acct.isInternal).toBe(true);
});

test('loads the user when given an id, and handles a missing user', async () => {
    User.findByPk.mockResolvedValue(null);
    const acct = await getAccountPlan('ghost');
    expect(acct.subject).toBeNull();
    expect(acct.isUnpaid).toBe(true);
});
