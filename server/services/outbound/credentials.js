// One place that decides which WhatsApp number and token an account sends with.
// Manual keys (Settings) win; the embedded-signup token on User is the fallback.
const clean = (v) => String(v || '').replace(/[^\x20-\x7E]/g, '').trim();

// Since Phase 5a.2 the account comes from WhatsappAccounts (services/whatsappAccounts.js), which is
// kept as a copy of the columns below. If the owner has no row there, the old rule is used and the
// row is copied, so a missed copy cannot stop sending.
async function resolveCredentials(ownerId) {
    if (!ownerId) return null;
    const wa = require('../whatsappAccounts');
    const account = await wa.accountOf(ownerId);
    // A sign-up that has a token and a WABA but no number yet cannot send (migration 0010)
    if (account && !clean(account.phoneNumberId)) return null;
    if (account) {
        return { token: clean(account.accessToken), phoneNumberId: clean(account.phoneNumberId), wabaId: account.wabaId || null, from: account.source };
    }
    const old = await resolveFromOldColumns(ownerId);
    if (old) wa.reportMissingRow(ownerId, 'credentials');
    return old;
}

// The rule before Phase 5a.2: manual keys in Settings win, then the Facebook sign-up fields.
async function resolveFromOldColumns(ownerId) {
    const Settings = require('../../models/Settings');
    const User = require('../../models/User');
    const s = await Settings.findOne({ where: { userId: ownerId }, attributes: ['userId', 'metaAccessToken', 'metaPhoneNumberId', 'metaBusinessAccountId'] });
    if (s?.metaAccessToken && s?.metaPhoneNumberId) {
        return { token: clean(s.metaAccessToken), phoneNumberId: clean(s.metaPhoneNumberId), wabaId: s.metaBusinessAccountId || null, from: 'settings' };
    }
    const u = await User.findByPk(ownerId, { attributes: ['id', 'fbAccessToken', 'metaPhoneNumberId', 'wabaId'] });
    if (u?.fbAccessToken && u?.metaPhoneNumberId) {
        return { token: clean(u.fbAccessToken), phoneNumberId: clean(u.metaPhoneNumberId), wabaId: u.wabaId || null, from: 'user' };
    }
    return null;
}

// Bluetick's own number = the WhatsApp of the linked platform CRM account.
async function resolvePlatformAccount() {
    const SystemConfig = require('../../models/SystemConfig');
    const config = await SystemConfig.getCachedConfig();
    const ownerId = config?.settings?.linkedAdminUserId;
    if (!ownerId) return null;
    const creds = await resolveCredentials(ownerId);
    return creds ? { ownerId, ...creds } : null;
}

// Same credentials in the { userId, metaAccessToken, metaPhoneNumberId } shape that the inbox and
// developer API routes expect (they used to read Settings only, so Facebook-sign-in accounts
// without manual keys were told "WhatsApp not configured").
async function resolveSendSettings(ownerId) {
    const c = await resolveCredentials(ownerId);
    return c ? { userId: ownerId, metaAccessToken: c.token, metaPhoneNumberId: c.phoneNumberId, metaBusinessAccountId: c.wabaId } : null;
}

module.exports = { resolveCredentials, resolvePlatformAccount, resolveSendSettings };
