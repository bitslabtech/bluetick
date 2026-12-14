/**
 * Handles Meta's "account_alerts" webhook: messaging limit increase denied / deferred / needs info,
 * green tick (OBA) decisions and a lost profile photo. Each alert notifies the owner (bell), and
 * the ones that need action are kept on the user so Settings > WhatsApp can show them until fixed.
 * Needs the "account_alerts" field subscribed in the Meta app dashboard.
 */
const User = require('../models/User');
const { statusOf, saveStatus } = require('./whatsappAccounts');
const SystemNotification = require('../models/SystemNotification');
const { getIo } = require('../socket');

const ALERTS = {
    INCREASED_CAPABILITIES_ELIGIBILITY_DEFERRED: {
        title: 'Messaging limit not raised yet',
        action: 'Keep sending good-quality messages for a few days. If your business is not verified, verify it in Meta Business Suite.'
    },
    INCREASED_CAPABILITIES_ELIGIBILITY_NEED_MORE_INFO: {
        title: 'Meta needs identity verification',
        action: 'Complete identity verification in Meta Business Suite > Security Center. Meta reviews the limit again after that.'
    },
    INCREASED_CAPABILITIES_ELIGIBILITY_FAILED: {
        title: 'Messaging limit increase refused',
        action: 'Meta refused the increase because of past messaging activity. Contact Meta support to appeal.'
    },
    OBA_APPROVED: {
        title: 'Green tick approved',
        action: 'Your number is now an Official Business Account.'
    },
    OBA_REJECTED: {
        title: 'Green tick request rejected',
        action: 'Review Meta\'s Official Business Account criteria, adjust your display name if needed, and request again.'
    },
    PROFILE_PICTURE_LOST: {
        title: 'WhatsApp profile photo removed',
        action: 'Upload a new profile photo in WhatsApp Manager.'
    }
};

const isLimitAlert = (type) => String(type || '').startsWith('INCREASED_CAPABILITIES_');

async function handleAccountAlert(userId, value = {}) {
    const info = value.alert_info || {};
    const type = info.alert_type;
    const known = ALERTS[type];
    console.log(`[WA ALERT] ${type} (${info.alert_severity}, ${info.alert_status}) for user ${userId}`);
    if (!type) return;

    const user = await User.findByPk(userId);
    if (!user) return;

    const wa = await statusOf(userId, user);
    const stored = wa?.metaAccountAlert;
    if (info.alert_status === 'NONE') {
        // Meta says the alert no longer applies.
        if (stored?.type === type) await saveStatus(userId, { metaAccountAlert: null });
        return;
    }

    if (type === 'OBA_APPROVED') {
        if (stored?.type === 'OBA_REJECTED') await saveStatus(userId, { metaAccountAlert: null });
    } else {
        await saveStatus(userId, {
            metaAccountAlert: {
                type,
                severity: info.alert_severity || 'WARNING',
                title: known?.title || 'WhatsApp account alert',
                action: known?.action || null,
                description: info.alert_description || null,
                // The limit when the alert came: a higher limit later means it is resolved.
                tier: isLimitAlert(type) ? (wa?.metaTier || null) : null,
                at: new Date().toISOString()
            }
        });
    }

    const notifType = type === 'OBA_APPROVED' ? 'Success'
        : info.alert_severity === 'CRITICAL' ? 'Error'
        : info.alert_severity === 'INFORMATIONAL' ? 'Info' : 'Warning';
    const message = [info.alert_description, known?.action].filter(Boolean).join(' ');

    await SystemNotification.create({
        recipient: user.email,
        type: notifType,
        title: known?.title || 'WhatsApp account alert',
        message: message || `Meta sent an account alert: ${type}.`,
        target: `User: ${user.email}`,
        status: 'Sent'
    });
    getIo().to(userId).emit('notification_update');
    getIo().to(userId).emit('account_alert', { type });
}

/** True when a limit alert is resolved: the messaging limit has gone up since it arrived. `status` has metaAccountAlert and metaTier. */
function isAlertResolved(status) {
    const alert = status && status.metaAccountAlert;
    if (!alert || !isLimitAlert(alert.type)) return false;
    const tier = status.metaTier;
    return !(!tier || ['UNKNOWN', 'TIER_NOT_SET', 'TIER_250', alert.tier].includes(tier));
}

/** Drops a limit alert from a User row once the limit has gone up (the Facebook sign-up flow, which still saves the row itself). */
function clearResolvedAlert(user) {
    if (!isAlertResolved(user)) return false;
    user.metaAccountAlert = null;
    return true;
}

module.exports = { handleAccountAlert, clearResolvedAlert, isAlertResolved, ALERTS };
