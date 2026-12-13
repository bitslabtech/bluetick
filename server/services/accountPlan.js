/**
 * Plan-ids migration (stage 2): resolve the plan that governs an account.
 *
 * One place answers "what plan is this account on?" so every caller agrees:
 *   - team members are governed by the workspace OWNER's subscription (fixes H5);
 *   - the plan is found by id first (rename-safe), falling back to the stored
 *     name/alias while ids may still be missing on old rows;
 *   - there is NO "Free" plan — an unmatched name (the "Free" sentinel) or a
 *     past-expiry date resolves to no plan: the unpaid/expired state.
 *
 * Returns the full Plan instance (or null) plus the governing subscription
 * fields, so callers read limits/flags/included add-ons straight off `.plan`.
 */
const { resolvePlan } = require('./planIds');

/**
 * @param {string|object} userOrId  a user id, or a loaded User instance
 * @param {{ now?: Date }} [opts]
 * @returns {Promise<{
 *   subject: object|null,   // the user whose subscription governs (owner for members)
 *   account: object|null,   // the user passed in
 *   plan: object|null,      // resolved Plan instance, or null = unpaid/expired
 *   planId: string|null,
 *   planStatus: string|null,
 *   planExpiry: Date|null,
 *   isExpired: boolean,     // planExpiry is in the past
 *   isUnpaid: boolean,      // no plan row, or expired → locked (no Free tier)
 *   isInternal: boolean
 * }>}
 */
async function getAccountPlan(userOrId, opts = {}) {
    const User = require('../models/User');

    let account = userOrId;
    if (userOrId && typeof userOrId === 'string') account = await User.findByPk(userOrId);

    if (!account) {
        return { subject: null, account: null, plan: null, planId: null, planStatus: null, planExpiry: null, isExpired: false, isUnpaid: true, isInternal: false };
    }

    // Team members inherit the workspace owner's subscription (H5).
    let subject = account;
    if (account.parentUserId) {
        const owner = await User.findByPk(account.parentUserId);
        if (owner) subject = owner;
    }

    // Resolve the plan: id first (rename-safe), then name/alias as a fallback.
    let plan = null;
    // Plans come from memory (utils/planCache.js, Phase 3 batch 6), not a database read per call.
    const { getPlans, getPlanById } = require('../utils/planCache');
    if (subject.planId) {
        plan = await getPlanById(subject.planId);
    }
    if (!plan && subject.plan) {
        const plans = await getPlans();
        plan = resolvePlan(subject.plan, plans).plan;
    }

    const now = opts.now || new Date();
    const isExpired = !!(subject.planExpiry && new Date(subject.planExpiry) < now);

    return {
        subject,
        account,
        plan: plan || null,
        planId: plan ? plan.id : null,
        planStatus: subject.planStatus,
        planExpiry: subject.planExpiry,
        isExpired,
        isUnpaid: !plan || isExpired,
        isInternal: !!(plan && plan.isInternal),
    };
}

/**
 * Resolve the Plan for an already-loaded user-like object (req.user after the
 * auth middleware, or a Plan owner loaded by a public route) WITHOUT reloading
 * the user or re-doing owner inheritance — the caller already holds the right
 * subject. Id first (rename-safe), then name/alias. Returns the Plan or null.
 * @param {{ planId?: string, plan?: string }} userLike
 */
async function resolvePlanForUser(userLike) {
    if (!userLike) return null;
    const { getPlans, getPlanById } = require('../utils/planCache');
    if (userLike.planId) {
        const p = await getPlanById(userLike.planId);
        if (p) return p;
    }
    if (userLike.plan) {
        const plans = await getPlans();
        return resolvePlan(userLike.plan, plans).plan;
    }
    return null;
}

module.exports = { getAccountPlan, resolvePlanForUser };
