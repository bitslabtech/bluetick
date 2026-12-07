/**
 * One place that answers "may this account use surface X?", given the plan context from
 * services/accountPlan.getAccountPlan() (#32). Before this, the same question was answered
 * differently in different places — most notably the developer API blocked trials
 * (planStatus must be 'Active'), while the in-app "Integrations & API" screen let a trial
 * user create keys the API would then reject. These helpers are the single source of truth
 * so every surface agrees.
 *
 * Locked product decision (#32 / decision #4): the developer API is for paying customers
 * only — trial, pending, expired or suspended accounts are refused.
 *
 * Each helper takes an `acct` as returned by getAccountPlan (so callers that already resolved
 * the plan don't resolve it twice) and returns a plain, serialisable result.
 */

/**
 * Developer API access (the x-api-key gateway and the in-app key/webhook management that
 * governs it). Allowed only on a live, paid, active plan whose plan row includes API access.
 * Returns { ok: true } or { ok: false, status, code, error, expiredAt? } ready to send.
 */
function apiAccess(acct) {
    if (!acct || !acct.plan || !acct.plan.allowApiAccess) {
        return {
            ok: false,
            status: 403,
            code: 'PLAN_NO_API_ACCESS',
            error: 'Your current subscription plan does not include Developer API access. Please upgrade.',
        };
    }
    // Trial / Pending / anything not Active is refused (covers manual suspensions too).
    if (acct.planStatus && acct.planStatus !== 'Active') {
        return {
            ok: false,
            status: 403,
            code: 'PLAN_INACTIVE',
            error: `Your subscription is currently ${acct.planStatus}. Please contact support or renew your plan.`,
        };
    }
    if (acct.isExpired) {
        return {
            ok: false,
            status: 403,
            code: 'PLAN_EXPIRED',
            error: 'Your subscription has expired. Please renew your plan to continue using the API.',
            expiredAt: acct.planExpiry,
        };
    }
    return { ok: true };
}

/**
 * Whether the app should wall a user to checkout (no usable plan). Platform admins never are;
 * a trial is allowed to use the app (it is a usable state), so only a genuinely unpaid/expired
 * non-trial account is walled. This is the flag /api/auth/me sends the client.
 */
function appRequiresCheckout(acct, { isAdmin } = {}) {
    if (isAdmin) return false;
    return !!acct && !!acct.isUnpaid && acct.planStatus !== 'Trial';
}

module.exports = { apiAccess, appRequiresCheckout };
