const { Op } = require('sequelize');
const User = require('../models/User');
const Plan = require('../models/Plan');
const Contact = require('../models/Contact');
const Template = require('../models/Template');
const ChatMessage = require('../models/ChatMessage');
const Conversation = require('../models/Conversation');

/**
 * Fetch the user's current plan limits from the DB dynamically.
 * Always reads from DB so plan upgrades/downgrades take effect immediately.
 *
 * ⚠️  EXPIRY-AWARE: If the user's planExpiry is in the past, they are treated
 * as a Free-tier user for ALL limit checks — regardless of what planStatus the
 * scheduler has written yet. This prevents the 10-minute scheduler lag from
 * granting expired users paid-tier write access.
 *
 * Returns:
 *   { messageLimit, contactLimit, templateLimit, planName, isExpiredDowngrade }
 *   -1 means unlimited for any field.
 */
const getUserPlanLimits = async (userId) => {
    const user = await User.findByPk(userId);
    if (!user) throw new Error('User not found');

    // Superadmins are exempt from all plan limits
    if (user.isAdmin) {
        return {
            planName: 'Superadmin',
            messageLimit: -1,
            contactLimit: -1,
            templateLimit: -1,
            quickReplyLimit: -1,
            tagLimit: -1,
            groupLimit: -1,
            isExpiredDowngrade: false
        };
    }

    // ── Resolve the governing plan (rename-safe) ───────────────────────────────
    // getAccountPlan finds the plan by id first (falling back to the name), and
    // for a team member uses the workspace owner's subscription. There is no
    // "Free" plan: an unmatched name or a past-expiry date resolves to no plan.
    // Expiry safety-net: a past planExpiry falls back to the default limits
    // immediately, even if the scheduler hasn't flipped planStatus yet.
    const { getAccountPlan } = require('../services/accountPlan');
    const acct = await getAccountPlan(user);
    const isExpiredDowngrade = acct.isExpired;
    const plan = isExpiredDowngrade ? null : acct.plan;
    const planName = isExpiredDowngrade ? 'Free' : (acct.plan ? acct.plan.name : (user.plan || 'Free'));

    // Add any purchased top-up bonuses to the base limits (only for non-expired users).
    // Top-ups live on the workspace owner (acct.subject), not a team member.
    const topupMessages = isExpiredDowngrade ? 0 : (acct.subject?.extraTopupMessages || 0);
    const topupContacts = isExpiredDowngrade ? 0 : (acct.subject?.extraTopupContacts || 0);

    return {
        planName,
        isExpiredDowngrade,
        messageLimit:    (plan?.messageLimit   ?? 30)  === -1 ? -1 : (plan?.messageLimit   ?? 30)  + topupMessages,
        contactLimit:    (plan?.contactLimit   ?? 10)  === -1 ? -1 : (plan?.contactLimit   ?? 10)  + topupContacts,
        templateLimit:   plan?.templateLimit   ?? 2,
        quickReplyLimit: plan?.quickReplyLimit ?? 10,
        tagLimit:        plan?.tagLimit        ?? 10,
        groupLimit:      plan?.groupLimit      ?? 5
    };
};

/**
 * Generic limit check helper.
 * @param {number} used   - Current usage count
 * @param {number} limit  - Plan limit (-1 = unlimited)
 * @returns {{ allowed: boolean, used: number, limit: number }}
 */
const checkLimit = (used, limit) => ({
    allowed: limit === -1 || used < limit,
    used,
    limit
});

/**
 * Messages counted toward the plan this month (owner's time zone).
 * Read from the outbound gateway's allowance counter, which covers every feature that sends
 * (campaigns, inbox, API, flowbot, auto-replies, AI, store, OTP, forms, ...). Failed and blocked
 * messages are not counted; deleting a campaign or chat does not give quota back.
 */
const getMonthlyMessageCount = async (userId) => {
    return require('../services/outbound/allowance').getUsed(userId);
};

/**
 * Count contacts belonging to a user.
 */
const getContactCount = async (userId) => {
    return Contact.count({ where: { userId } });
};

/**
 * Count templates belonging to a user.
 */
const getTemplateCount = async (userId) => {
    return Template.count({ where: { userId } });
};

/**
 * Count quick replies belonging to a user/workspace.
 */
const getQuickReplyCount = async (userId) => {
    const QuickReply = require('../models/QuickReply');
    return QuickReply.count({ where: { userId } });
};

/**
 * Count tags/labels belonging to a user/workspace.
 */
const getTagCount = async (userId) => {
    const Label = require('../models/Label');
    return Label.count({ where: { userId } });
};

/**
 * Count groups belonging to a user/workspace.
 */
const getGroupCount = async (userId) => {
    const Group = require('../models/Group');
    return Group.count({ where: { userId } });
};

module.exports = {
    getUserPlanLimits,
    checkLimit,
    getMonthlyMessageCount,
    getContactCount,
    getTemplateCount,
    getQuickReplyCount,
    getTagCount,
    getGroupCount
};

