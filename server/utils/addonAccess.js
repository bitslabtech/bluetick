// Who may use an add-on, decided in one place.
//
// An account has an add-on when EITHER
//   1. it bought it: a UserAddon row with status 'active' whose period has not ended (no end = lifetime), OR
//   2. its current plan includes it (Plan.includedAddons) and that plan is Active or Trial and not expired.
//
// Plan-included access is worked out live from the plan instead of being copied onto the account, so trials,
// admin plan changes, expiry extensions and downgrades are always right without extra bookkeeping.
// A UserAddon row with status 'included' only stores that account's settings (e.g. AI bot config); it never
// grants access by itself.
//
// "isActive" on an Addon means "for sale in the marketplace". It is deliberately NOT checked here, so hiding
// an add-on never cuts off people who already paid for it or whose plan includes it.

const Addon = require('../models/Addon');
const UserAddon = require('../models/UserAddon');
const { findOrCreateRow } = require('./findOrCreateRow');
const User = require('../models/User');
const Plan = require('../models/Plan');

const RENEW_WINDOW_DAYS = 14;
const DAY_MS = 86400000;

const isPurchaseLive = (ua, now = new Date()) =>
    !!ua && ua.status === 'active' && (!ua.currentPeriodEnd || new Date(ua.currentPeriodEnd) > now);

/** The end of a period that starts at `from`; null for one-time (lifetime) add-ons. */
function periodEnd(addon, from) {
    if (!addon.isRecurring) return null;
    const end = new Date(from);
    if (addon.recurringInterval === 'year') end.setFullYear(end.getFullYear() + 1);
    else end.setMonth(end.getMonth() + 1); // 'month' (the only other allowed value)
    return end;
}

/** { endsAt } when the account's live plan includes this add-on, else null. */
async function planAccess(ownerId, moduleKey, now = new Date()) {
    // Resolve the plan by id (rename-safe) via the shared helper.
    const { getAccountPlan } = require('../services/accountPlan');
    const acct = await getAccountPlan(ownerId, { now });
    if (!acct.subject || !['Active', 'Trial'].includes(acct.planStatus)) return null;
    if (acct.planExpiry && new Date(acct.planExpiry) <= now) return null;
    const keys = Array.isArray(acct.plan?.includedAddons) ? acct.plan.includedAddons : [];
    return keys.includes(moduleKey) ? { endsAt: acct.planExpiry || null } : null;
}

/**
 * @param {string} ownerId  the workspace owner's id (team members already resolve to it in auth)
 * @param {string|object} addonOrKey  an Addon instance or its module_key
 * @returns {{ addon, userAddon, active: boolean, source: 'purchase'|'plan'|null, endsAt: Date|null }}
 */
async function getAddonAccess(ownerId, addonOrKey) {
    const addon = typeof addonOrKey === 'string'
        ? await Addon.findOne({ where: { module_key: addonOrKey } })
        : addonOrKey;
    if (!addon) return { addon: null, userAddon: null, active: false, source: null, endsAt: null };

    const now = new Date();
    const userAddon = await UserAddon.findOne({ where: { userId: ownerId, addonId: addon.id } });
    if (isPurchaseLive(userAddon, now)) {
        return { addon, userAddon, active: true, source: 'purchase', endsAt: userAddon.currentPeriodEnd || null };
    }
    const plan = await planAccess(ownerId, addon.module_key, now);
    if (plan) return { addon, userAddon, active: true, source: 'plan', endsAt: plan.endsAt };

    const purchased = userAddon && userAddon.status !== 'included';
    return { addon, userAddon, active: false, source: null, endsAt: purchased ? userAddon.currentPeriodEnd || null : null };
}

/** True when the account may use the add-on with this module_key. */
async function hasAddon(ownerId, moduleKey) {
    return (await getAddonAccess(ownerId, moduleKey)).active;
}

/**
 * May this account start a purchase of the add-on now? Returns { ok: true } or { ok: false, status, error }.
 * Renewal of a bought add-on is allowed in the last RENEW_WINDOW_DAYS of its period.
 */
function canBuy(access, now = new Date()) {
    const { addon, userAddon, source } = access;
    const boughtBefore = !!userAddon && userAddon.status !== 'included';
    if (!addon.isActive && !boughtBefore) {
        return { ok: false, status: 404, error: 'Add-on not found or unavailable' };
    }
    if (access.active && source === 'plan') {
        return { ok: false, status: 400, error: 'This add-on is included in your plan.' };
    }
    if (access.active && source === 'purchase') {
        if (!userAddon.currentPeriodEnd) {
            return { ok: false, status: 400, error: 'You already own this add-on.' };
        }
        const opensAt = new Date(new Date(userAddon.currentPeriodEnd).getTime() - RENEW_WINDOW_DAYS * DAY_MS);
        if (now < opensAt) {
            return {
                ok: false, status: 400, code: 'RENEW_NOT_OPEN', renewFrom: opensAt,
                error: `Your add-on is active. You can renew it from ${opensAt.toDateString()}.`
            };
        }
    }
    return { ok: true };
}

/**
 * Switch the add-on on (or extend it) for one paid or free period. A renewal adds the new period after the
 * current end date, so renewing early never loses days. Returns the saved UserAddon.
 */
async function grantPeriod(ownerId, addon, { transaction } = {}) {
    const now = new Date();
    const existing = await UserAddon.findOne({ where: { userId: ownerId, addonId: addon.id }, transaction });
    const live = isPurchaseLive(existing, now);
    const base = live && existing.currentPeriodEnd ? new Date(existing.currentPeriodEnd) : now;
    const end = periodEnd(addon, base);

    if (existing) {
        existing.status = 'active';
        if (!live) existing.currentPeriodStart = now;
        existing.currentPeriodEnd = end;
        await existing.save({ transaction });
        return existing;
    }
    const [row, created] = await findOrCreateRow(UserAddon, {
        where: { userId: ownerId, addonId: addon.id },
        defaults: { userId: ownerId, addonId: addon.id, status: 'active', currentPeriodStart: now, currentPeriodEnd: end },
        transaction,
    });
    if (created) return row;
    // A simultaneous grant created the row first (unique index from migration 0003): extend that row instead
    return grantPeriod(ownerId, addon, { transaction });
}

module.exports = { getAddonAccess, hasAddon, canBuy, grantPeriod, periodEnd, isPurchaseLive, RENEW_WINDOW_DAYS };
