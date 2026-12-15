/**
 * Handles Meta's "phone_number_name_update" webhook: once a display name is approved the number
 * is re-registered so the name takes effect, and the account owner is told the outcome.
 * Needs the "phone_number_name_update" field subscribed in the Meta app dashboard.
 */
const User = require('../models/User');
const SystemNotification = require('../models/SystemNotification');
const { getIo } = require('../socket');
const { registerPhone, digits } = require('../utils/waRegistration');
const { fetchPhoneDetails, phoneDetailsPatch } = require('../utils/waPhoneStatus');
const { statusOf, saveStatus, accountsOfWaba } = require('./whatsappAccounts');

/**
 * The account whose connected number the webhook is about. The payload carries only the WhatsApp
 * account id and the phone number, so no match means we do nothing rather than guess.
 */
async function findAccount(wabaId, displayPhone) {
    const rows = await accountsOfWaba(wabaId);

    for (const row of rows) {
        const user = await User.findByPk(row.ownerId);
        if (!user) continue;
        const phoneNumberId = row.phoneNumberId;
        const accessToken = row.accessToken;
        if (!phoneNumberId || !accessToken) continue;

        let number = row.displayPhoneNumber;
        if (!number) {
            number = (await fetchPhoneDetails(phoneNumberId, accessToken).catch(() => null))?.display_phone_number;
        }
        if (digits(number) && digits(number) === digits(displayPhone)) {
            return { user, phoneNumberId, accessToken, displayPhone: number };
        }
    }
    return null;
}

async function notify(user, type, title, message) {
    await SystemNotification.create({
        recipient: user.email, type, title, message, target: `User: ${user.email}`, status: 'Sent'
    });
    getIo().to(user.id).emit('notification_update');
}

async function handleNameUpdate(wabaId, value = {}) {
    const { decision, requested_verified_name: name, rejection_reason: reason } = value;
    console.log(`[WA NAME] Display name decision for WABA ${wabaId}: ${decision}`);
    if (decision !== 'APPROVED' && decision !== 'REJECTED') return; // PENDING / DEFERRED: nothing to do yet

    const account = await findAccount(String(wabaId), value.display_phone_number);
    if (!account) {
        console.warn(`[WA NAME] No connected account matches WABA ${wabaId}, ignoring.`);
        return;
    }
    const { user, phoneNumberId, accessToken, displayPhone } = account;

    const registration = decision === 'APPROVED'
        ? await registerPhone({ phoneNumberId, accessToken, displayPhone })
        : null;

    try {
        const details = await fetchPhoneDetails(phoneNumberId, accessToken);
        await saveStatus(user.id, phoneDetailsPatch(await statusOf(user.id, user), details));
    } catch (err) {
        console.warn('[WA NAME] Could not refresh phone status:', err.response?.data?.error?.message || err.message);
    }

    if (decision === 'REJECTED') {
        await notify(user, 'Error', 'WhatsApp display name rejected',
            `Meta rejected the display name "${name}"${reason ? ` (${reason})` : ''}. Edit it in WhatsApp Manager.`);
    } else if (registration.success) {
        await notify(user, 'Success', 'WhatsApp display name approved',
            `"${name}" is approved and has been applied to your number. It appears in chat lists once Meta raises your messaging limit.`);
    } else {
        console.error(`[WA NAME] Re-register failed for user ${user.id}:`, registration.code, registration.error);
        await notify(user, 'Warning', 'Display name approved but not applied yet',
            `"${name}" is approved, but we could not apply it: ${registration.hint || registration.error} Then open Settings > WhatsApp and press "Re-register number" within 14 days.`);
    }
}

module.exports = { handleNameUpdate };
