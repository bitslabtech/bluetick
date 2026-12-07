/**
 * The single, deterministic source of the platform owner account (#40).
 *
 * Platform-wide configuration (OTP settings, payment gateways, SMTP, branding, security policy) lives
 * on the primary admin's Settings row. Several places looked this admin up as
 * `User.findOne({ where: { isAdmin: true } })` — some ordered by createdAt, some not — so with more
 * than one admin the platform config could be read from DIFFERENT admins depending on row order.
 *
 * Everything now resolves the platform owner through here: the OLDEST admin, with the id as a stable
 * tie-breaker, so every caller always agrees on the same account.
 */
function getPlatformOwner(options = {}) {
    const User = require('../models/User');
    return User.findOne({
        where: { isAdmin: true },
        order: [['createdAt', 'ASC'], ['id', 'ASC']],
        ...options,
    });
}

/** Convenience: the platform owner's Settings row (or null). */
async function getPlatformSettings() {
    const owner = await getPlatformOwner({ attributes: ['id'] });
    if (!owner) return null;
    const Settings = require('../models/Settings');
    return Settings.findOne({ where: { userId: owner.id } });
}

module.exports = { getPlatformOwner, getPlatformSettings };
