const axios = require('axios');
const SystemConfig = require('../models/SystemConfig');
const User = require('../models/User');
const Settings = require('../models/Settings');
const { findOrCreateRow } = require('../utils/findOrCreateRow');
const outbound = require('./outbound');
const { buildTemplateData } = require('../utils/inboxRecord');

// The last sender and admin-alert settings that worked, kept in memory so health alerts can still go
// out when the database is unreachable or stuck (13 Dec 2026: every alert of a 17-minute outage was held
// back until the database freed up, because sending one reads the database first). Refreshed on every
// normal send and by the health monitor while the database is fine. Never logged or returned.
const alertRoute = { sender: null, settings: null, refreshedAt: null };
function rememberSender(phoneId, token) {
    alertRoute.sender = { phoneId, token };
    alertRoute.refreshedAt = new Date();
}
function rememberAlertSettings(settings) {
    alertRoute.settings = {
        adminNotificationNumbers: settings.adminNotificationNumbers || [],
        adminNotificationEvents: settings.adminNotificationEvents || {},
    };
}

// Meta request body for one message
function buildMetaPayload(to, type, payload) {
    const data = { messaging_product: 'whatsapp', recipient_type: 'individual', to, type };
    if (type === 'text') {
        data.text = { preview_url: true, body: payload.body };
    } else if (type === 'template') {
        data.template = {
            name: payload.templateName,
            language: { code: payload.languageCode || 'en' },
            components: payload.components || []
        };
    }
    return data;
}

/**
 * Variable map: each event's ordered variable keys that get injected into
 * WhatsApp template parameters as {{1}}, {{2}}, {{3}} etc.
 * Must match the template body placeholders exactly.
 */
const EVENT_VARIABLE_MAP = {
    user_registered:        ['name', 'email'],
    purchase_made:          ['name', 'plan', 'amount'],
    payment_failed:         ['name', 'plan'],
    support_ticket_raised:  ['name', 'subject'],
    support_ticket_replied: ['name', 'subject'],
    feature_suggestion:     ['name', 'suggestion'],
    tech_partner_request:   ['name', 'company'],
    contact_inquiry:        ['name', 'message'],
    system_error:           ['error'],
    trial_expiring:         ['name', 'days'],
    nfc_order:              ['name', 'orderId'],
    payout_request:         ['name', 'amount'],
    ai_tokens_depleted:     ['name'],
    addon_installed:        ['name', 'addonName'],
    health_down:            ['check', 'status', 'detail'],
    health_recovered:       ['check', 'duration'],
};


// opts.source: key from services/outbound/sources.js (platform_*); opts.refs: ledger links
const sendSystemMessage = async (to, type, payload, opts = {}) => {
    try {
        const config = await SystemConfig.getCachedConfig();
        const linkedAdminId = config?.settings?.linkedAdminUserId;

        if (!linkedAdminId) {
            console.warn('System Messenger: No linked platform CRM account. Aborting message.');
            return { success: false, error: 'No linked account' };
        }

        // Normalize phone: strip all non-digits so '+919952084440' and '919952084440'
        // always resolve to the same conversation ('919952084440').
        const normalizedTo = String(to).replace(/\D/g, '');

        // Fetch the linked admin user to get their Meta credentials
        const adminUser = await User.findByPk(linkedAdminId);
        if (!adminUser) {
            console.warn('System Messenger: Linked account not found. Aborting message.');
            return { success: false, error: 'Linked account not found' };
        }

        const adminSettings = await Settings.findOne({ where: { userId: linkedAdminId } });
        if (!adminSettings || !adminSettings.metaPhoneNumberId || !adminSettings.metaAccessToken) {
            console.warn('System Messenger: Linked account lacks WhatsApp configuration. Aborting message.');
            return { success: false, error: 'Linked account not configured' };
        }

        const token = adminSettings.metaAccessToken.replace(/[^\x20-\x7E]/g, '').trim();
        const phoneId = adminSettings.metaPhoneNumberId.replace(/[^\x20-\x7E]/g, '').trim();
        rememberSender(phoneId, token);

        const data = buildMetaPayload(normalizedTo, type, payload); // always digits-only to Meta API

        // Outbound gateway: platform messages are ledgered but never count in a customer's stats
        const sent = await outbound.sendMessage({
            ownerId: linkedAdminId,
            source: opts.source || 'platform_message',
            payload: data,
            refs: opts.refs || {},
            credentials: { token, phoneNumberId: phoneId }
        });
        if (!sent.ok) {
            const e = new Error(sent.error || 'System message not sent');
            e.response = { data: sent.data || { error: { message: sent.error, code: sent.errorCode } } };
            throw e;
        }
        const res = { data: sent.data };

        // Track stats for the admin user
        if (adminUser.totalMessagesSent !== undefined) {
            adminUser.increment('totalMessagesSent');
        }

        // ==========================================
        // Log to Chat Database for Inbox Visibility
        // ==========================================
        try {
            const Conversation = require('../models/Conversation');
            const ChatMessage = require('../models/ChatMessage');
            const Contact = require('../models/Contact');

            // Find or Create Conversation — always use normalizedTo for consistency
            let conversation = await Conversation.findOne({
                where: { userId: linkedAdminId, phoneNumber: normalizedTo }
            });

            if (!conversation) {
                // Try to get the contact name from the Contacts table
                const contact = await Contact.findOne({
                    where: { userId: linkedAdminId, phone: normalizedTo }
                });
                const contactName = contact?.name || normalizedTo;

                [conversation] = await findOrCreateRow(Conversation, {
                    where: { userId: linkedAdminId, phoneNumber: normalizedTo },
                    defaults: {
                        userId: linkedAdminId,
                        phoneNumber: normalizedTo,
                        contactName: contactName,
                        unreadCount: 0
                    }
                });
            } else if (conversation.contactName === conversation.phoneNumber || conversation.contactName === normalizedTo) {
                // Conversation exists but name is still just the phone number — try to update it
                const contact = await Contact.findOne({
                    where: { userId: linkedAdminId, phone: normalizedTo }
                });
                if (contact?.name) {
                    conversation.contactName = contact.name;
                    await conversation.save();
                }
            }

            let msgBody = '';
            let templateData = null;
            if (type === 'text') {
                msgBody = payload.body;
            } else if (type === 'template') {
                // Header media (e.g. the invoice PDF), filled-in body, footer and buttons
                const built = await buildTemplateData({
                    ownerId: linkedAdminId,
                    templateName: payload.templateName,
                    languageCode: payload.languageCode,
                    components: payload.components
                });
                templateData = built.templateData;
                msgBody = built.bodyText || `Template: ${payload.templateName}`;
            }

            const logged = await ChatMessage.create({
                conversationId: conversation.id,
                messageId: res.data?.messages?.[0]?.id || `sys_${Date.now()}`,
                direction: 'OUTBOUND',
                type: type,
                body: msgBody,
                templateData: templateData,
                status: 'sent',
                timestamp: new Date()
            });

            conversation.lastMessage = msgBody;
            conversation.lastMessageAt = new Date();
            await conversation.save();
            try { require('../socket').getIo().to(linkedAdminId).emit('new_message', { conversation, message: logged }); } catch (_) { /* socket optional */ }

        } catch (dbErr) {
            console.error('System Messenger: Failed to log message to DB:', dbErr.message);
        }

        return { success: true, data: res.data };
    } catch (err) {
        console.error('System Messenger Error:', err.response?.data || err.message);
        return { success: false, error: err.response?.data || err.message };
    }
};

// Which messages an admin alert sends: one per admin number, as a template (template mode) or text.
// Returns [] when the event is switched off or no admin numbers are set.
function planAdminAlert(settings, eventName, messageText, variables = {}, opts = {}) {
    const eventsConfig = settings.adminNotificationEvents || {};
    const eventConfig = eventsConfig[eventName];

    // If event key doesn't exist (and isn't on by default) or is explicitly disabled, bail out
    if (!eventConfig && !opts.defaultEnabled) return [];
    if (eventConfig && eventConfig.enabled === false) return [];

    const numbers = settings.adminNotificationNumbers || [];
    if (!Array.isArray(numbers) || numbers.length === 0) return [];

    const templateModeEnabled = eventsConfig.templateModeEnabled === true;
    const plan = [];
    for (const phone of numbers) {
        const to = String(phone).replace(/\D/g, '');
        if (!to) continue;
        if (templateModeEnabled && eventConfig?.templateName) {
            // Template mode: variables in declaration order become {{1}}, {{2}}...
            const varKeys = EVENT_VARIABLE_MAP[eventName] || [];
            const parameters = varKeys.map(key => ({ type: 'text', text: String(variables[key] || 'N/A') }));
            plan.push({
                to, type: 'template',
                payload: {
                    templateName: eventConfig.templateName,
                    languageCode: eventConfig.languageCode || 'en',
                    components: parameters.length > 0 ? [{ type: 'body', parameters }] : []
                }
            });
        } else {
            // Text mode (works only within the 24h session window)
            plan.push({ to, type: 'text', payload: { body: `🚨 *Admin Alert*\n\n${messageText}` } });
        }
    }
    return plan;
}

/**
 * Sends an admin alert to all configured admin phone numbers for a given event.
 *
 * Supports two modes:
 *  - Template mode (templateModeEnabled = true): Sends an approved Meta WhatsApp
 *    template with variables substituted into {{1}}, {{2}} etc.
 *  - Text mode (fallback): Sends a plain text message (works only within 24h session window).
 *
 * @param {string} eventName  - The event key (e.g. 'user_registered')
 * @param {string} messageText - The fallback text message
 * @param {object} [variables] - Key→value map of variables for template substitution
 *                               e.g. { name: 'John', email: 'john@x.com', plan: 'Pro' }
 * @param {object} [opts]
 * @param {boolean} [opts.defaultEnabled] - send even when the event has no saved setting yet
 *                               (events added after the admin last saved their notification settings)
 */
const sendAdminAlert = async (eventName, messageText, variables = {}, opts = {}) => {
    try {
        const config = await SystemConfig.getCachedConfig();
        const settings = config?.settings || {};
        rememberAlertSettings(settings);

        let successCount = 0;
        for (const m of planAdminAlert(settings, eventName, messageText, variables, opts)) {
            const result = await sendSystemMessage(m.to, m.type, m.payload, { source: 'platform_alert' });
            if (result?.success) successCount++;
        }
        return successCount > 0;
    } catch (err) {
        console.error('[SystemMessenger] Error sending admin alert:', err.message);
        return false;
    }
};

/**
 * Sends an admin alert with the remembered sender and settings, without touching the database (through
 * the gateway's no-ledger path; no inbox copy). For health alerts while the database is down or stuck.
 * Returns false when nothing is remembered yet (the server has not sent or refreshed since it started).
 */
const sendAdminAlertDirect = async (eventName, messageText, variables = {}, opts = {}) => {
    const { sender, settings } = alertRoute;
    if (!sender || !settings) return false;
    let successCount = 0;
    for (const m of planAdminAlert(settings, eventName, messageText, variables, opts)) {
        const sent = await outbound.sendWithoutLedger({
            source: 'platform_alert',
            credentials: { token: sender.token, phoneNumberId: sender.phoneId },
            payload: buildMetaPayload(m.to, m.type, m.payload),
        });
        if (sent.ok) successCount++;
        else console.error('[SystemMessenger] Direct admin alert not sent:', sent.error);
    }
    return successCount > 0;
};

/** Reads the sender and alert settings from the database into memory (the health monitor calls this). */
const refreshAlertRoute = async () => {
    const config = await SystemConfig.getCachedConfig();
    const settings = config?.settings || {};
    rememberAlertSettings(settings);
    const linkedAdminId = settings.linkedAdminUserId;
    if (!linkedAdminId) return false;
    const adminSettings = await Settings.findOne({
        where: { userId: linkedAdminId }, attributes: ['metaPhoneNumberId', 'metaAccessToken']
    });
    if (!adminSettings || !adminSettings.metaPhoneNumberId || !adminSettings.metaAccessToken) return false;
    rememberSender(
        adminSettings.metaPhoneNumberId.replace(/[^\x20-\x7E]/g, '').trim(),
        adminSettings.metaAccessToken.replace(/[^\x20-\x7E]/g, '').trim()
    );
    return true;
};

const hasAlertRoute = () => !!(alertRoute.sender && alertRoute.settings);

module.exports = {
    sendSystemMessage,
    sendAdminAlert,
    sendAdminAlertDirect,
    refreshAlertRoute,
    hasAlertRoute,
    planAdminAlert,
    EVENT_VARIABLE_MAP
};
