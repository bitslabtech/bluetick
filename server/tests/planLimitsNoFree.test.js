/**
 * getUserPlanLimits (utils/planLimits.js) — no-free-tier backstop (decision #1).
 * An account whose governing subscription resolves to NO plan (the retired "Free"
 * sentinel / a deleted plan) or whose plan has expired is locked to zero limits,
 * not dropped to a shadow free tier. A live plan keeps its own limits plus top-ups.
 * Models and the plan resolver are stubbed; no database.
 */
jest.mock('../models/User', () => ({ findByPk: jest.fn() }));
jest.mock('../models/Plan', () => ({}));
jest.mock('../models/Contact', () => ({ count: jest.fn() }));
jest.mock('../models/Template', () => ({ count: jest.fn() }));
jest.mock('../models/ChatMessage', () => ({}));
jest.mock('../models/Conversation', () => ({}));
jest.mock('../services/accountPlan', () => ({ getAccountPlan: jest.fn() }));

const User = require('../models/User');
const { getAccountPlan } = require('../services/accountPlan');
const { getUserPlanLimits } = require('../utils/planLimits');

const LIVE_PLAN = { messageLimit: 1000, contactLimit: 500, templateLimit: 20, quickReplyLimit: 50, tagLimit: 30, groupLimit: 10 };

beforeEach(() => {
    jest.clearAllMocks();
    User.findByPk.mockResolvedValue({ id: 'u1', isAdmin: false });
});

test('a live plan uses its own limits plus the owner\'s top-ups', async () => {
    getAccountPlan.mockResolvedValue({ isExpired: false, plan: LIVE_PLAN, subject: { extraTopupMessages: 100, extraTopupContacts: 50 } });
    const limits = await getUserPlanLimits('u1');
    expect(limits.messageLimit).toBe(1100);
    expect(limits.contactLimit).toBe(550);
    expect(limits.templateLimit).toBe(20);
    expect(limits.isExpiredDowngrade).toBe(false);
});

test('no resolved plan (the "Free" sentinel) is locked to zero limits', async () => {
    getAccountPlan.mockResolvedValue({ isExpired: false, plan: null, subject: { extraTopupMessages: 100, extraTopupContacts: 50 } });
    const limits = await getUserPlanLimits('u1');
    expect(limits).toMatchObject({ messageLimit: 0, contactLimit: 0, templateLimit: 0, quickReplyLimit: 0, tagLimit: 0, groupLimit: 0 });
    expect(limits.planName).toBe('None');
});

test('an expired plan is locked to zero — no shadow free tier, no top-ups', async () => {
    getAccountPlan.mockResolvedValue({ isExpired: true, plan: LIVE_PLAN, subject: { extraTopupMessages: 100, extraTopupContacts: 50 } });
    const limits = await getUserPlanLimits('u1');
    expect(limits).toMatchObject({ messageLimit: 0, contactLimit: 0, templateLimit: 0 });
    expect(limits.isExpiredDowngrade).toBe(true);
});

test('superadmins stay unlimited and never resolve a plan', async () => {
    User.findByPk.mockResolvedValue({ id: 'admin', isAdmin: true });
    const limits = await getUserPlanLimits('admin');
    expect(limits.messageLimit).toBe(-1);
    expect(limits.contactLimit).toBe(-1);
    expect(getAccountPlan).not.toHaveBeenCalled();
});

test('an unlimited (-1) plan limit stays unlimited, top-ups ignored', async () => {
    getAccountPlan.mockResolvedValue({ isExpired: false, plan: { ...LIVE_PLAN, messageLimit: -1 }, subject: { extraTopupMessages: 100 } });
    const limits = await getUserPlanLimits('u1');
    expect(limits.messageLimit).toBe(-1);
});
