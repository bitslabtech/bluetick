// One place that decides which WhatsApp number and token an account sends with: the owner's
// WhatsappAccounts row (a Facebook sign-up or the manual keys, whichever was saved last).
const clean = (v) => String(v || '').replace(/[^\x20-\x7E]/g, '').trim();

async function resolveCredentials(ownerId) {
    if (!ownerId) return null;
    const wa = require('../whatsappAccounts');
    const account = await wa.accountOf(ownerId);
    // A sign-up that has a token and a WABA but no number yet cannot send (migration 0010)
    if (account && !clean(account.phoneNumberId)) return null;
    if (account) {
        return { token: clean(account.accessToken), phoneNumberId: clean(account.phoneNumberId), wabaId: account.wabaId || null, from: account.source };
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
