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
 * Returns { ok: true } or { ok: false, status, code, error, action, planName, expiredAt? } ready
 * to send. `error` says what to do in plain words; `action` ('buy', 'upgrade' or 'renew') and
 * `planName` let the Integrations screen label its button.
 */
function apiAccess(acct) {
    const planName = acct?.plan?.name || null;
    if (!acct || !acct.plan || !acct.plan.allowApiAccess) {
        return {
            ok: false,
            status: 403,
            code: 'PLAN_NO_API_ACCESS',
            action: 'upgrade',
            planName,
            error: planName
                ? `Your ${planName} plan doesn't include the API. Upgrade to a plan with API access to use the API and webhooks.`
                : 'Your account has no plan with API access. Choose a plan with API access to use the API and webhooks.',
        };
    }
    // Trial / Pending / anything not Active is refused (covers manual suspensions too).
    if (acct.planStatus === 'Trial') {
        return {
            ok: false,
            status: 403,
            code: 'PLAN_INACTIVE',
            action: 'buy',
            planName,
            error: `API access isn't part of the free trial. Buy the ${planName} plan to use the API and webhooks.`,
        };
    }
    if ((acct.planStatus && acct.planStatus !== 'Active') || acct.isExpired) {
        const expired = acct.isExpired || acct.planStatus === 'Expired';
        const out = {
            ok: false,
            status: 403,
            code: acct.planStatus && acct.planStatus !== 'Active' ? 'PLAN_INACTIVE' : 'PLAN_EXPIRED',
            action: 'renew',
            planName,
            error: expired
                ? `Your ${planName} plan has expired. Renew it to use the API and webhooks.`
                : `Your ${planName} plan isn't active. Renew it to use the API and webhooks.`,
        };
        if (acct.isExpired) out.expiredAt = acct.planExpiry;
        return out;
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
