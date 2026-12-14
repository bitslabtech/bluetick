const express = require('express');
const { GRAPH_URL } = require('../config/metaGraph');
const router = express.Router();
const crypto = require('crypto');
const axios = require('axios');
const { Sequelize, Op } = require('sequelize');
const { normalizePhone, phoneVariants } = require('../utils/normalizePhone');
const { getIo, emitNewMessageToTeam } = require('../socket');
const { pushToWorkspace, senderLabel } = require('../utils/pushNotifications');
const { recordInboundEvent, runEvent } = require('../services/webhookInbox');
const Conversation = require('../models/Conversation');
const ChatMessage = require('../models/ChatMessage');
const MessageLog = require('../models/MessageLog');
const Settings = require('../models/Settings');
const User = require('../models/User');
const Template = require('../models/Template');
const SystemNotification = require('../models/SystemNotification');
const { handleNameUpdate } = require('../services/waDisplayName');
const { handleAccountAlert } = require('../services/waAccountAlerts');
const { saveStatus } = require('../services/whatsappAccounts');
const UserAddon = require('../models/UserAddon');
const Addon = require('../models/Addon');
const Contact = require('../models/Contact'); // NEW
const { findOrCreateRow } = require('../utils/findOrCreateRow');
const { fireCapiEvent } = require('./ctwa'); // Phase 5: CAPI auto-fire
const Flow = require('../models/Flow'); // NEW
const ContactFlowState = require('../models/ContactFlowState'); // NEW
const FlowRunner = require('../services/FlowRunner'); // NEW
const { getMonthlyMessageCount } = require('../utils/planLimits');
const { applyAutoTags } = require('../services/AutoTagger'); // Auto-Tagging Engine
const { processAndStoreBuffer } = require('../utils/storageProvider');
const path = require('path');
const { isWhatsAppApiNumber, API_TO_API_ERROR } = require('../utils/apiNumberGuard');
const outboundStatus = require('../services/outbound/status');
const outbound = require('../services/outbound');

// Map a Meta 'failed' status to a clear, user-facing reason.
// Shared by campaign logs and the live inbox so both show the same wording.
const friendlyMetaError = (statusUpdate) => {
    const code = statusUpdate?.errors?.[0]?.code;
    const raw = statusUpdate?.errors?.[0]?.title || 'Meta Error';
    switch (code) {
        case 131026: return 'Number is not on WhatsApp';
        case 131009: return 'Invalid WhatsApp number';
        case 131021: return 'Recipient opted out of messages';
        case 131051: return 'Message type not supported for this recipient';
        case 131008: return 'Required parameter missing';
        case 131047: return 'Message failed — recipient not reachable';
        case 131031: return 'Business account restricted by Meta';
        case 130472: return 'Recipient is in a Meta A/B test — message not sent';
        default:     return raw || 'Message delivery failed';
    }
};
const fs = require('fs');
const { MAX_RETRIES, RETRY_DELAYS_HOURS } = require('../utils/retryConfig'); // Bug #13 — single source of truth

// GET /api/webhook/:userId - Webhook Verification
router.get('/:userId', async (req, res) => {
    try {
        const userId = req.params.userId;

        // Hardcoded Token
        const verify_token = process.env.WEBHOOK_VERIFY_TOKEN;

        const mode = req.query['hub.mode'];
        const token = req.query['hub.verify_token'];
        const challenge = req.query['hub.challenge'];

        if (mode && token) {
            if (mode === 'subscribe' && token === verify_token) {
                console.log(`[WEBHOOK] VERIFIED for user ${userId}`);
                res.status(200).send(challenge);
            } else {
                res.sendStatus(403);
            }
        } else {
            res.sendStatus(400);
        }
    } catch (error) {
        console.error('[WEBHOOK] Verification Error:', error);
        res.sendStatus(500);
    }
});

// POST /api/webhook/:userId - Receive Messages and Status Updates
router.post('/:userId', (req, res, next) => {
    // HMAC signature verification
    const signature = req.headers['x-hub-signature-256'];
    if (!signature) {
        console.warn(`[WEBHOOK] No signature provided`);
        return res.sendStatus(403);
    }
    
    const secret = process.env.FB_CLIENT_SECRET;
    if (!secret) {
        console.warn(`[WEBHOOK] FB_CLIENT_SECRET is not configured!`);
        return res.sendStatus(500);
    }

    const expectedSig = 'sha256=' + crypto
        .createHmac('sha256', secret)
        .update(req.rawBody || JSON.stringify(req.body))
        .digest('hex');

    // Length-guard before timingSafeEqual: it throws a RangeError on a length mismatch, which would
    // otherwise surface as a 500 + admin alert instead of a clean 403 for a malformed signature.
    const sigBuf = Buffer.from(signature);
    const expBuf = Buffer.from(expectedSig);
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
        console.warn(`[WEBHOOK] Invalid signature`);
        return res.sendStatus(403);
    }
    next();
}, async (req, res) => {
    // ── Durable inbox (#10) ──────────────────────────────────────────────────────
    // Persist the verified event BEFORE acking, so a crash/restart can never lose it (Meta does
    // not resend once we 200). Then ack within Meta's ~20s window, then process in the background.
    // Anything left PENDING is reprocessed by the sweeper, which is safe because inbound handling
    // is idempotent (messages are deduplicated by messageId and side-effects run once).
    const recorded = await recordInboundEvent({ source: 'whatsapp', routeUserId: req.params.userId, body: req.body });

    res.sendStatus(200);

    if (!recorded) {
        // DB hiccup while recording — fall back to in-process handling so the event isn't dropped.
        setImmediate(() => processWhatsAppWebhook(req.body, req.params.userId).catch((e) => console.error('[WEBHOOK ERROR]', e.message)));
        return;
    }
    if (recorded.alreadyDone) return;            // a Meta redelivery of an already-processed event
    if (recorded.isNew) {
        // First delivery: process now. A concurrent redelivery (still PENDING) is left for the
        // sweeper, so the same event is never processed twice at the same time.
        setImmediate(() => runEvent(recorded.event));
    }
});

/**
 * Process one WhatsApp webhook event. Free of req/res so both the live handler and the durable
 * inbox sweeper can call it. Throws on failure so the inbox retries instead of losing the event.
 */
async function processWhatsAppWebhook(rawBody, paramUserId) {
    // Delivery-status updates that could not be saved. The rest of the event still runs; then the event
    // fails so the durable inbox retries it (status updates only move forward, inbound messages are
    // de-duplicated, so a retry is safe). Before 13 Dec 2026 these were only logged and the event was
    // marked done, so the status was lost (plan bug 5.20).
    const statusErrors = [];
    try {
        // Do not log the raw body — it contains customer phone numbers and message text.
        console.log(`[WEBHOOK] Processing event (object: ${rawBody?.object}, entries: ${rawBody?.entry?.length || 0})`);

        const body = rawBody;

        if (body.object !== 'whatsapp_business_account') {
            return; // nothing to process
        }

        let userId = paramUserId;
        let user = null;

        // In Embedded Signup, a single Meta App receives webhooks for multiple users.
        // The webhook URL might be hardcoded to an admin's userId in the App Dashboard.
        // So we must dynamically route the webhook to the correct User based on the phone_number_id or WABA ID in the payload.
        let foundSettings = null;
        // Phase 5a.2: the owner of the number (or WABA) from WhatsappAccounts; the old Settings lookup
        // below only runs when no row matches, in case the copy missed it
        let ownerFound = false;
        try {
            const wa = require('../services/whatsappAccounts');
            for (const entry of body.entry) {
                for (const change of entry.changes) {
                    const owner = await wa.ownerOfNumber(change.value?.metadata?.phone_number_id, entry.id);
                    if (owner) {
                        userId = owner;
                        ownerFound = true;
                        foundSettings = await Settings.findOne({ where: { userId: owner } });
                        break;
                    }
                }
                if (ownerFound) break;
            }
        } catch (e) {
            console.error('[WEBHOOK ERROR] Could not look up the number in WhatsappAccounts:', e.message);
        }
        try {
            for (const entry of ownerFound ? [] : body.entry) {
                const wabaId = entry.id;
                for (const change of entry.changes) {
                    const phoneNumberId = change.value?.metadata?.phone_number_id;
                    if (phoneNumberId) {
                        foundSettings = await Settings.findOne({ where: { metaPhoneNumberId: String(phoneNumberId) } });
                    }
                    if (!foundSettings && wabaId) {
                        foundSettings = await Settings.findOne({ where: { metaBusinessAccountId: String(wabaId) } });
                    }
                    if (foundSettings) {
                        userId = foundSettings.userId;
                        break;
                    }
                }
                if (foundSettings) break;
            }
        } catch (e) {
            console.error('[WEBHOOK ERROR] Failed to dynamically resolve userId:', e.message);
        }
        if (!ownerFound && foundSettings) require('../services/whatsappAccounts').reportMissingRow(foundSettings.userId, 'webhook');

        user = await User.findByPk(userId);
        if (!user) {
            console.error(`[WEBHOOK ERROR] Unknown User ID: ${userId}`);
            return; // acked already; nothing to process for an unknown user
        }

        // Loaded once per event and shared by every branch below (plan 7.2 step 4). Before 13 Dec 2026
        // the account's Settings were read up to 4 times per inbound message, the User up to 3 times and
        // each campaign log up to 3 times per status. Nothing here writes Settings, and a shared
        // MessageLog instance carries its own updates, so the copies stay current within the event.
        let eventSettings = foundSettings;
        const getEventSettings = async () => {
            if (eventSettings === null) eventSettings = await Settings.findOne({ where: { userId } });
            return eventSettings;
        };
        // The number and token to reply with, from WhatsappAccounts (Phase 5a.2), once per event;
        // { metaAccessToken, metaPhoneNumberId, metaBusinessAccountId } or null when not connected
        let eventCreds;
        const getEventCreds = async () => {
            if (eventCreds === undefined) eventCreds = await require('../services/outbound/credentials').resolveSendSettings(userId);
            return eventCreds;
        };
        const logsByMessageId = new Map();
        const findLogByMessageId = async (messageId) => {
            if (!messageId) return null;
            if (!logsByMessageId.has(messageId)) {
                logsByMessageId.set(messageId, await MessageLog.findOne({ where: { messageId } }));
            }
            return logsByMessageId.get(messageId);
        };

        for (const entry of body.entry) {
            for (const change of entry.changes) {
                // ─── 0. HANDLE TEMPLATE STATUS UPDATES ───
                if (change.field === 'message_template_status_update') {
                    const statusUpdate = change.value;
                    const metaTemplateId = statusUpdate.message_template_id;
                    const eventStatus = statusUpdate.event; // "APPROVED", "REJECTED", "FLAGGED", "PAUSED", etc.
                    const templateName = statusUpdate.message_template_name;
                    const rejectReason = statusUpdate.reason;
                    // Meta sends new_category when it reclassifies a template (e.g. UTILITY → MARKETING)
                    const newCategory = statusUpdate.new_category || null;

                    console.log(`[WEBHOOK] Template Status Update: ${templateName} -> ${eventStatus}${newCategory ? ` (category reclassified to ${newCategory})` : ''}`);

                    try {
                        // Meta sends message_template_id as a number (bigint) in the webhook payload,
                        // but our DB column metaTemplateId is varchar. Cast to String to avoid
                        // PostgreSQL "operator does not exist: character varying = bigint" error.
                        const metaIdStr = String(metaTemplateId);
                        const template = await Template.findOne({ where: { metaTemplateId: metaIdStr, userId } });
                        if (template) {
                            let categoryChanged = false;
                            template.status = eventStatus;

                            // ── Sync category if Meta reclassified this template ──────────────────
                            if (newCategory && template.category !== newCategory) {
                                console.log(`[WEBHOOK] Template "${templateName}" category reclassified: ${template.category} → ${newCategory}`);
                                template.category = newCategory;
                                categoryChanged = true;
                            }

                            await template.save();

                            // ── Save pauseReason via raw SQL (column may not exist on older DB schemas) ──
                            if (eventStatus === 'PAUSED' || eventStatus === 'APPROVED') {
                                try {
                                    const { sequelize } = require('../config/database');
                                    const newPauseReason = eventStatus === 'PAUSED' ? (rejectReason || 'HIGH_BLOCK_RATE') : null;
                                    await sequelize.query(
                                        `UPDATE "Templates" SET "pauseReason" = :pauseReason WHERE id = :id`,
                                        { replacements: { pauseReason: newPauseReason, id: template.id }, type: sequelize.QueryTypes.UPDATE }
                                    );
                                } catch (_) {
                                    // pauseReason column not yet migrated — OK, skip silently
                                }
                            }

                            if (user) {
                                let type = 'Info';
                                let message = `Your template "${templateName}" status is now ${eventStatus}.`;

                                if (eventStatus === 'APPROVED') {
                                    type = 'Success';
                                    message = `Great news! Your template "${templateName}" has been approved by Meta.`;
                                } else if (eventStatus === 'PAUSED') {
                                    type = 'Warning';
                                    message = `⚠️ Your template "${templateName}" has been PAUSED by Meta due to poor user feedback (e.g., users reporting it as Spam or blocking it). Please go to Templates, revise or delete this template to prevent further quality rating drops.`;
                                } else if (eventStatus === 'REJECTED') {
                                    type = 'Error';
                                    message = `Your template "${templateName}" was rejected by Meta. ${rejectReason ? 'Reason: ' + rejectReason : ''}`;
                                }

                                // Extra notification if Meta changed the category
                                if (categoryChanged) {
                                    await SystemNotification.create({
                                        recipient: user.email,
                                        type: 'Warning',
                                        title: 'Template Category Changed by Meta',
                                        message: `Meta reclassified your template "${templateName}" from its previous category to ${newCategory}. This may affect how it is billed and displayed.`,
                                        target: `User: ${user.email}`,
                                        status: 'Sent'
                                    });
                                }

                                await SystemNotification.create({
                                    recipient: user.email,
                                    type: type,
                                    title: `Template ${eventStatus}`,
                                    message: message,
                                    target: `User: ${user.email}`,
                                    status: 'Sent'
                                });

                                getIo().to(userId).emit('notification_update');
                                getIo().to(userId).emit('template_status_update', {
                                    id: template.id,
                                    status: eventStatus,
                                    ...(categoryChanged && { category: newCategory })
                                });
                            }
                        } else {
                            console.log(`[WEBHOOK] No Template found for metaTemplateId: ${metaTemplateId}`);
                        }
                    } catch (err) {
                        console.error('[WEBHOOK ERROR] Failed to update template status from webhook:', err.message);
                    }
                    continue;
                }

                // ─── 0b. HANDLE PHONE NUMBER QUALITY RATING UPDATES ─────────────────────
                // Meta fires this when the quality rating changes (GREEN ↔ YELLOW ↔ RED)
                // Webhook field: "phone_number_quality_update"
                if (change.field === 'phone_number_quality_update') {
                    const qUpdate = change.value;
                    // e.g. { display_phone_number: "+1...", event: "QUALITY_RATING_CHANGED",
                    //         current_limit: "TIER_50", previous_quality_rating: "GREEN", new_quality_rating: "YELLOW" }
                    const newRating  = qUpdate.new_quality_rating || qUpdate.current_quality_rating || null;
                    const prevRating = qUpdate.previous_quality_rating || null;
                    console.log(`[WEBHOOK] Quality Rating Update: ${prevRating} → ${newRating}`);

                    try {
                        if (user && newRating) {
                            await saveStatus(user.id, { metaQualityRating: newRating });

                            // Build notification based on direction of change
                            let notifType    = 'Info';
                            let notifTitle   = 'WhatsApp Quality Rating Changed';
                            let notifMessage = `Your WhatsApp quality rating changed to ${newRating}.`;

                            if (newRating === 'RED') {
                                notifType    = 'Error';
                                notifTitle   = '🚨 Quality Rating Dropped to RED';
                                notifMessage = 'Your WhatsApp quality rating dropped to RED due to high block/report rates. Pause broadcast campaigns immediately and resume after 5–7 days of no bulk sends.';
                            } else if (newRating === 'YELLOW') {
                                notifType    = 'Warning';
                                notifTitle   = '⚠️ Quality Rating Dropped to YELLOW';
                                notifMessage = 'Your WhatsApp quality rating is now YELLOW. Reduce campaign volume and ensure all marketing templates include an opt-out button to prevent further drops.';
                            } else if (newRating === 'GREEN' && prevRating && prevRating !== 'GREEN') {
                                notifType    = 'Success';
                                notifTitle   = '✅ Quality Rating Restored to GREEN';
                                notifMessage = 'Great news! Your WhatsApp quality rating recovered to GREEN. You can safely resume normal campaign volume.';
                            }

                            await SystemNotification.create({
                                recipient: user.email,
                                type: notifType,
                                title: notifTitle,
                                message: notifMessage,
                                target: `User: ${user.email}`,
                                status: 'Sent'
                            });

                            getIo().to(userId).emit('notification_update');
                            getIo().to(userId).emit('quality_rating_update', { newRating, prevRating });
                        }
                    } catch (err) {
                        console.error('[WEBHOOK ERROR] Failed to handle quality rating update:', err.message);
                    }
                    continue;
                }

                // ─── Display name review result. Needs the "phone_number_name_update" webhook field subscribed. ───
                if (change.field === 'phone_number_name_update') {
                    try {
                        await handleNameUpdate(entry.id, change.value);
                    } catch (err) {
                        // Not rethrown: a retry would call Meta's register again, which is capped at 10 per 72h.
                        console.error('[WEBHOOK ERROR] Failed to handle display name update:', err.message);
                    }
                    continue;
                }

                // ─── Meta account alerts (limit increase deferred / refused, green tick, profile photo). ───
                // Needs the "account_alerts" webhook field subscribed.
                if (change.field === 'account_alerts') {
                    try {
                        await handleAccountAlert(userId, change.value);
                    } catch (err) {
                        console.error('[WEBHOOK ERROR] Failed to handle account alert:', err.message);
                    }
                    continue;
                }

                // ─── 0c. HANDLE ACCOUNT UPDATE EVENTS ───────────────────────────────────────
                // Meta fires this when account-level status changes, e.g.:
                //   • Phone number registered (PENDING → CONNECTED)
                //   • Phone number flagged / disabled
                //   • Account review outcome
                // Webhook field: "account_update"
                if (change.field === 'account_update') {
                    const accUpdate = change.value;
                    const event = accUpdate.event; // e.g. "PHONE_NUMBER_QUALITY_FLAGGED", "ACCOUNT_REVIEW_UPDATE"
                    const phoneNumber = accUpdate.phone_number || accUpdate.display_phone_number || null;
                    console.log(`[WEBHOOK] Account Update event: ${event} | phone: ${phoneNumber}`, JSON.stringify(accUpdate));

                    // Build a user-facing notification for critical account events
                    try {
                        if (user) {
                            let notifType    = 'Info';
                            let notifTitle   = 'WhatsApp Account Update';
                            let notifMessage = `Your WhatsApp account received an update: ${event}.`;

                            if (event === 'PHONE_NUMBER_QUALITY_FLAGGED' || event === 'FLAGGED') {
                                notifType    = 'Warning';
                                notifTitle   = '⚠️ WhatsApp Phone Number Flagged';
                                notifMessage = 'Your WhatsApp Business phone number has been flagged by Meta due to poor user feedback. Please review your message quality and reduce campaign volume.';
                            } else if (event === 'PHONE_NUMBER_BANNED' || event === 'DISABLED') {
                                notifType    = 'Error';
                                notifTitle   = '🚨 WhatsApp Phone Number Banned';
                                notifMessage = 'Your WhatsApp Business phone number has been banned by Meta. Please contact Meta Business Support to appeal this decision.';
                            } else if (event === 'ACCOUNT_REVIEW_UPDATE') {
                                const decision = accUpdate.decision || '';
                                notifType    = decision === 'APPROVED' ? 'Success' : decision === 'REJECTED' ? 'Error' : 'Info';
                                notifTitle   = `WhatsApp Account Review: ${decision || 'Updated'}`;
                                notifMessage = `Your WhatsApp account review result: ${decision || event}. Check WhatsApp Manager for details.`;
                            }

                            await SystemNotification.create({
                                recipient: user.email,
                                type: notifType,
                                title: notifTitle,
                                message: notifMessage,
                                target: `User: ${user.email}`,
                                status: 'Sent'
                            });

                            getIo().to(userId).emit('notification_update');
                            getIo().to(userId).emit('account_update', { event, phoneNumber, raw: accUpdate });
                        }
                    } catch (err) {
                        console.error('[WEBHOOK ERROR] Failed to handle account_update event:', err.message);
                    }
                    continue;
                }

                // ─── WhatsApp voice calls (customer-initiated). Needs the "calls" webhook field subscribed. ───
                if (change.field === 'calls') {
                    try {
                        const callSettings = await getEventSettings();
                        if (callSettings) {
                            await require('../services/CallService').handleCallsWebhook({
                                ownerId: userId,
                                settings: callSettings,
                                value: change.value,
                            });
                        }
                    } catch (err) {
                        console.error('[WEBHOOK ERROR] Failed to handle calls event:', err.message);
                    }
                    continue;
                }

                if (change.field !== 'messages') continue;


                const value = change.value;

                // ─── 1. HANDLE STATUS UPDATES (Delivered / Read / Failed) ───
                // This covers BOTH campaign messages (MessageLog) AND inbox messages (ChatMessage)
                if (value.statuses && value.statuses.length > 0) {
                    for (const statusUpdate of value.statuses) {
                        const metaMessageId = statusUpdate.id;
                        // Meta sends lowercase: 'sent', 'delivered', 'read', 'failed'
                        const rawStatus = statusUpdate.status;
                        const upperStatus = rawStatus.toUpperCase();

                        console.log(`[WEBHOOK] Status Update: ${upperStatus} for messageId: ${metaMessageId}`);

                        // Ledger: forward-only status, pricing, failure reason (all reports read this)
                        try { await outboundStatus.applyStatus(userId, statusUpdate); }
                        catch (ledgerErr) {
                            console.error('[WEBHOOK] Ledger status update failed:', ledgerErr.message);
                            statusErrors.push(`ledger: ${ledgerErr.message}`);
                        }

                        // --- Update Campaign MessageLog ---
                        try {
                            const log = await findLogByMessageId(metaMessageId);
                            if (log && !outboundStatus.canMove(log.status, rawStatus)) {
                                console.log(`[WEBHOOK] MessageLog ${log.id}: ignoring out-of-order ${upperStatus} (already ${log.status})`);
                            } else if (log) {
                                console.log(`[WEBHOOK] Found MessageLog (campaign): ${log.id} | Updating status: ${log.status} → ${upperStatus}`);
                                log.status = upperStatus;
                                if (statusUpdate.timestamp) log.metaTimestamp = statusUpdate.timestamp;
                                if (rawStatus === 'failed') {
                                    log.error = friendlyMetaError(statusUpdate);
                                }
                                await log.save();
                                console.log(`[WEBHOOK] MessageLog updated OK`);
                            } else {
                                console.log(`[WEBHOOK] No MessageLog found for messageId: ${metaMessageId}`);
                            }
                        } catch (err) {
                            console.error('[WEBHOOK ERROR] Failed to update MessageLog:', err.message);
                            statusErrors.push(`campaign log: ${err.message}`);
                        }

                        // --- Update/Create Inbox ChatMessage ---
                        try {
                            const chatMsg = await ChatMessage.findOne({ where: { messageId: metaMessageId } });
                            if (chatMsg && !outboundStatus.canMove(chatMsg.status, rawStatus)) {
                                console.log(`[WEBHOOK] ChatMessage ${chatMsg.id}: ignoring out-of-order ${rawStatus} (already ${chatMsg.status})`);
                            } else if (chatMsg) {
                                // Message already in inbox (e.g. inbound reply, or manual send)
                                console.log(`[WEBHOOK] Found ChatMessage (inbox): ${chatMsg.id} | Updating status: ${chatMsg.status} → ${rawStatus}`);
                                chatMsg.status = rawStatus;
                                // Keep the reason so the inbox can show why it failed (was a silent clock icon)
                                if (rawStatus === 'failed') chatMsg.errorMessage = friendlyMetaError(statusUpdate);
                                await chatMsg.save();

                                try {
                                    getIo().to(userId).emit('message_status_update', {
                                        messageId: metaMessageId,
                                        conversationId: chatMsg.conversationId,
                                        status: rawStatus,
                                        errorMessage: chatMsg.errorMessage || null
                                    });
                                    console.log(`[WEBHOOK] Socket emit message_status_update to room: ${userId}`);
                                } catch (socketErr) {
                                    console.error('[WEBHOOK ERROR] Socket emit failed:', socketErr.message);
                                }
                            } else if (rawStatus === 'delivered' || rawStatus === 'read') {
                                // ── OPTION A: First delivery confirmation for a campaign message ──
                                // No ChatMessage exists yet — create it now from the cached inboxPayload.
                                console.log(`[WEBHOOK] No ChatMessage found for ${metaMessageId} and status=delivered. Creating inbox entry (Option A).`);
                                try {
                                    const log = await findLogByMessageId(metaMessageId);
                                    if (log) {
                                        // Find or create the Conversation
                                        const logPhone = log.phone;
                                        const [conv] = await findOrCreateRow(Conversation, {
                                            where: { phoneNumber: logPhone, userId },
                                            defaults: {
                                                phoneNumber: logPhone,
                                                contactName: null, // no name yet: the inbox shows the phone number
                                                userId,
                                                lastMessage: '',
                                                lastMessageAt: new Date(),
                                                unreadCount: 0
                                            }
                                        });

                                        // Decode cached rich payload (written by campaignProcessor)
                                        let fullBody = `Campaign message`;
                                        let templateName = '';
                                        let templateLanguage = 'en';
                                        let richComponents = [];
                                        if (log.inboxPayload) {
                                            try {
                                                const cached = JSON.parse(log.inboxPayload);
                                                fullBody         = cached.fullBody         || fullBody;
                                                templateName     = cached.templateName     || templateName;
                                                templateLanguage = cached.templateLanguage || templateLanguage;
                                                richComponents   = cached.richComponents   || richComponents;
                                                if (cached.contactName && (!conv.contactName || conv.contactName === 'Unknown')) {
                                                    conv.contactName = cached.contactName;
                                                }
                                            } catch (_) { /* use defaults */ }
                                        }

                                        conv.lastMessage   = fullBody;
                                        conv.lastMessageAt = new Date();
                                        await conv.save();

                                        const newChatMsg = await ChatMessage.create({
                                            conversationId: conv.id,
                                            messageId: metaMessageId,
                                            direction: 'OUTBOUND',
                                            type: 'template',
                                            body: fullBody,
                                            templateData: {
                                                name: templateName,
                                                language: templateLanguage,
                                                components: richComponents
                                            },
                                            status: rawStatus, // 'read' when Meta's delivered webhook was missed
                                            source: 'campaign',
                                            timestamp: new Date()
                                        });

                                        try {
                                            getIo().to(userId).emit('new_message', { conversation: conv, message: newChatMsg });
                                        } catch (_se) { /* socket optional */ }

                                        console.log(`[WEBHOOK OPTION-A] ChatMessage created for delivered campaign msg ${metaMessageId}`);
                                    }
                                } catch (createErr) {
                                    console.error('[WEBHOOK OPTION-A] Failed to create ChatMessage on delivery:', createErr.message);
                                    statusErrors.push(`inbox copy: ${createErr.message}`);
                                }
                            } else {
                                console.log(`[WEBHOOK] No ChatMessage found for messageId: ${metaMessageId} (status=${rawStatus}) — skipping inbox update.`);
                            }
                        } catch (err) {
                            console.error('[WEBHOOK ERROR] Failed to update ChatMessage:', err.message);
                            statusErrors.push(`inbox message: ${err.message}`);
                        }

                        // --- Auto-mark Contact as 'Not on WhatsApp' on Meta error 131026 ---
                        // --- Handle 131049 (frequency cap) with progressive retries ---
                        if (rawStatus === 'failed' && statusUpdate.errors && statusUpdate.errors.length > 0) {
                            const errCode = statusUpdate.errors[0].code;

                            // 131049 = Per-user marketing frequency cap. Schedule a retry instead of hard-failing.
                            if (errCode === 131049) {
                                try {
                                    const log131049 = await findLogByMessageId(metaMessageId);
                                    if (log131049) {
                                        const currentRetryCount = log131049.retryCount || 0;

                                        // Progressive delay: Retry 1=8h, Retry 2=16h, Retry 3=24h (from retryConfig.js)
                                        if (currentRetryCount < MAX_RETRIES) {
                                            const delayHours = RETRY_DELAYS_HOURS[currentRetryCount];
                                            const retryAfter = new Date(Date.now() + delayHours * 60 * 60 * 1000);
                                            const nextRetryCount = currentRetryCount + 1;

                                            await log131049.update({
                                                status: 'RETRY_PENDING',
                                                retryCount: nextRetryCount,
                                                retryAfter: retryAfter,
                                                errorCode: 131049,
                                                error: `Frequency cap hit (131049). Retry ${nextRetryCount}/${MAX_RETRIES} scheduled in ${delayHours}h.`
                                            });
                                            console.log(`[WEBHOOK 131049] Scheduled retry ${nextRetryCount}/${MAX_RETRIES} for msgId ${metaMessageId} at ${retryAfter.toISOString()} (+${delayHours}h)`);
                                            await outboundStatus.markRetryPending(metaMessageId);
                                            // Same fields on the ledger row (Phase 5e.1)
                                            await require('../services/outbound/recipientExtras').mirror(
                                                { wamid: metaMessageId }, { retryCount: nextRetryCount, retryAfter });

                                            // OPTION A: No ChatMessage is created at send time.
                                            // The inbox shows the message only when Meta confirms
                                            // delivery after a successful retry (retryProcessor.js).

                                        } else {
                                            // All retries exhausted — permanently fail
                                            await log131049.update({
                                                status: 'FAILED',
                                                errorCode: 131049,
                                                error: `Frequency cap hit (131049). All ${MAX_RETRIES} retries exhausted.`
                                            });
                                            console.log(`[WEBHOOK 131049] All retries exhausted for msgId ${metaMessageId}. Marking FAILED permanently.`);
                                        }
                                    }
                                } catch (retryErr) {
                                    console.error('[WEBHOOK 131049] Failed to schedule retry:', retryErr.message);
                                }
                            }

                            // 131026 = Message undeliverable - recipient is not a WhatsApp user
                            if (errCode === 131026) {
                                try {
                                    // Use phoneVariants() so this works whether the contact was
                                    // saved with or without country code prefix.
                                    // e.g. Meta sends "919876543210"; contact stored as "9876543210"
                                    const variants = phoneVariants(statusUpdate.recipient_id);
                                    const updatedCount = await Contact.update(
                                        { status: 'Not on WhatsApp' },
                                        { where: { phone: { [Op.in]: variants }, userId: userId } }
                                    );
                                    if (updatedCount[0] > 0) {
                                        console.log(`[WEBHOOK] Contact(s) for ${statusUpdate.recipient_id} marked as "Not on WhatsApp" (variants tried: ${variants.join(', ')})`);
                                    } else {
                                        console.warn(`[WEBHOOK] 131026 received but no contact found for ${statusUpdate.recipient_id} (variants: ${variants.join(', ')})`);
                                    }
                                } catch (err) {
                                    console.error('[WEBHOOK ERROR] Failed to mark contact as Not on WhatsApp:', err.message);
                                }
                            }
                        }
                    }
                }

                // ─── 2. HANDLE INCOMING MESSAGES ───
                if (value.messages && value.messages.length > 0) {
                    for (const message of value.messages) {
                        // Meta leaves the profile name out for some senders (other API/business numbers,
                        // hidden names). No name -> null, and the inbox shows the phone number instead.
                        const contactName = (value.contacts?.[0]?.profile?.name || '').trim() || null;
                        const contactWaId = message.from; // Customer's WhatsApp ID (phone number)
                        const messageId = message.id;

                        // Meta never delivers replies to another WhatsApp API number (it still reports
                        // them "delivered"), so automated replies to one are not sent — see apiNumberGuard.
                        // Looked up at most once per message, and only when a reply is about to go out.
                        let _senderIsApiNumber;
                        const senderIsApiNumber = async () => (_senderIsApiNumber ??= await isWhatsAppApiNumber(contactWaId));
                        const timestamp = message.timestamp * 1000; // Unix seconds → ms

                        // ─── CTWA: Extract referral data from Meta Ad clicks ───
                        // Meta attaches a `referral` object when a customer messages via a WhatsApp Ad
                        const referralData = message.referral ? {
                            source_id: message.referral.source_id,       // The Facebook Ad ID
                            source_url: message.referral.source_url,     // URL of the ad creative
                            source_type: message.referral.source_type,   // 'ad', 'post', etc.
                            headline: message.referral.headline,          // Ad headline text
                            body: message.referral.body,                  // Ad body text
                            media_type: message.referral.media_type,      // 'image', 'video'
                            image_url: message.referral.image_url,        // Ad image URL
                            ctwa_clid: message.referral.ctwa_clid,        // Click tracking ID
                        } : null;

                        if (referralData) {
                            console.log(`[WEBHOOK][CTWA] Ad referral detected! Ad ID: ${referralData.source_id} | Headline: "${referralData.headline}"`);
                            // Phase 5: Auto-fire CAPI Lead event
                            try {
                                fireCapiEvent(user.id, 'Lead', {
                                    ph: [require('crypto').createHash('sha256').update(contactWaId).digest('hex')]
                                }).catch(() => {});
                            } catch (_capiErr) { /* non-fatal — do not abort message processing */ }
                        }

                        let messageType = message.type;
                        let messageBody = '';
                        let downloadedMediaUrl = null;

                        // --- DOWNLOAD INCOMING MEDIA ---
                        if (['image', 'document', 'audio', 'video', 'sticker'].includes(messageType)) {
                            try {
                                const mediaObj = message[messageType];
                                const mediaToken = (await getEventCreds())?.metaAccessToken;
                                if (mediaObj && mediaObj.id && mediaToken) {
                                    console.log(`[WEBHOOK] Downloading ${messageType} media ID: ${mediaObj.id}`);
                                    
                                    // 1. Get Media URL from Meta
                                    const mediaUrlRes = await axios.get(`${GRAPH_URL}/${mediaObj.id}`, {
                                        headers: { 'Authorization': `Bearer ${mediaToken}` }
                                    });
                                    
                                    if (mediaUrlRes.data && mediaUrlRes.data.url) {
                                        const metaMediaUrl = mediaUrlRes.data.url;
                                        
                                        // 2. Download Binary Data
                                        const fileRes = await axios.get(metaMediaUrl, {
                                            headers: { 'Authorization': `Bearer ${mediaToken}` },
                                            responseType: 'arraybuffer'
                                        });
                                        
                                        // 3. Process, compress, and save (R2/S3/Local) + add to Media Manager
                                        let mimeToUse = mediaObj.mime_type || 'application/octet-stream';
                                        let ext = 'bin';
                                        if (mimeToUse.includes('pdf')) ext = 'pdf';
                                        else if (mimeToUse.includes('png')) ext = 'png';
                                        else if (mimeToUse.includes('jpeg') || mimeToUse.includes('jpg')) ext = 'jpg';
                                        else if (mimeToUse.includes('mp4')) ext = 'mp4';
                                        else if (mimeToUse.includes('ogg')) ext = 'ogg';
                                        else if (mimeToUse.includes('webp')) ext = 'webp';
                                        else if (mimeToUse.includes('msword')) ext = 'doc';
                                        else if (mimeToUse.includes('openxmlformats')) ext = 'docx';

                                        const fileName = `whatsapp_inbox_${messageId.replace(/[^a-zA-Z0-9]/g, '')}.${ext}`;
                                        
                                        downloadedMediaUrl = await processAndStoreBuffer(
                                            Buffer.from(fileRes.data, 'binary'),
                                            fileName,
                                            mimeToUse,
                                            'whatsapp_inbox',
                                            userId,
                                            { 
                                                convertToWebp: false, // Do not convert incoming images to WebP
                                                registerMedia: true, // Show in Media Manager!
                                                mediaSource: 'whatsapp_inbox'
                                            }
                                        );
                                        
                                        console.log(`[WEBHOOK] Successfully processed and stored ${messageType} to ${downloadedMediaUrl}`);
                                    }
                                }
                            } catch (err) {
                                console.error(`[WEBHOOK ERROR] Failed to download media:`, err.response?.data || err.message);
                            }
                        }

                        switch (messageType) {
                            case 'text':
                                messageBody = message.text?.body || '';
                                break;
                            case 'image':
                                messageBody = downloadedMediaUrl ? '📸 Image Received' : '📸 Image Attachment';
                                break;
                            case 'document':
                                messageBody = downloadedMediaUrl ? (message.document?.filename || '📄 Document Received') : '📄 Document Attachment';
                                break;
                            case 'audio':
                                messageBody = downloadedMediaUrl ? '🎤 Audio Received' : '🎤 Audio Message';
                                break;
                            case 'video':
                                messageBody = downloadedMediaUrl ? '🎥 Video Received' : '🎥 Video Message';
                                break;
                            case 'sticker':
                                messageBody = downloadedMediaUrl ? '🖼️ Sticker Received' : '🖼️ Sticker Attachment';
                                break;
                            case 'button':
                                messageBody = message.button?.text || '';
                                break;
                            case 'location':
                                const loc = message.location || {};
                                messageBody = `📍 Location: ${loc.latitude || 0}, ${loc.longitude || 0}${loc.name ? ' — ' + loc.name : ''}${loc.address ? ' (' + loc.address + ')' : ''}`;
                                break;
                            case 'interactive':
                                const interactive = message.interactive || {};
                                if (interactive.type === 'button_reply') {
                                    messageBody = interactive.button_reply?.title || '';
                                } else if (interactive.type === 'list_reply') {
                                    messageBody = interactive.list_reply?.title || '';
                                } else {
                                    messageBody = `[Interactive: ${interactive.type}]`;
                                }
                                break;
                            case 'reaction':
                                messageBody = `[Reaction: ${message.reaction?.emoji || '👍'}]`;
                                break;
                            case 'contacts':
                                const contactName = message.contacts?.[0]?.name?.formatted_name || 'Contact';
                                messageBody = `👤 Shared Contact: ${contactName}`;
                                break;
                            case 'order':
                                messageBody = `🛒 Order Inquiry received`;
                                break;
                            case 'system':
                                messageBody = `[System Message: ${message.system?.body || ''}]`;
                                break;
                            case 'unsupported':
                                const errorTitle = message.errors?.[0]?.title || 'Unknown unsupported feature';
                                if (errorTitle.toLowerCase().includes('message type unknown') || errorTitle.toLowerCase().includes('unsupported')) {
                                    messageBody = `⚠️ [System: A WhatsApp API account tried to message you. Meta blocked the content because API-to-API messaging is not supported.]`;
                                } else {
                                    messageBody = `⚠️ [Unsupported Message: The sender sent a format that cannot be displayed. Reason: ${errorTitle}]`;
                                }
                                break;
                            default:
                                messageBody = `[${messageType}]`;
                                messageType = 'unknown';
                        }

                        console.log(`[WEBHOOK] Incoming message from ${contactWaId}: "${messageBody}"`);

                        // --- TRACK CAMPAIGN BUTTON CLICKS ---
                        const outboundContextId = message.context?.id || null;
                        // A reply or click proves the customer saw our messages, even with read receipts off
                        await outboundStatus.inferReadFromReply(userId, contactWaId, {
                            contextWamid: outboundContextId,
                            isClick: !!outboundContextId && (messageType === 'button' || messageType === 'interactive'),
                            at: new Date(timestamp || Date.now())
                        });
                        if (outboundContextId && (messageType === 'button' || messageType === 'interactive')) {
                            try {
                                const outboundLog = await findLogByMessageId(outboundContextId);
                                if (outboundLog) {
                                    console.log(`[WEBHOOK] Button click detected for outbound log ${outboundLog.id}. Button: ${messageBody}`);
                                    outboundLog.status = 'CLICKED';
                                    outboundLog.clickedButton = messageBody;
                                    await outboundLog.save();
                                    await require('../services/outbound/recipientExtras').mirror(
                                        { wamid: outboundContextId }, { clickedButton: messageBody }); // Phase 5e.1
                                }
                            } catch (err) {
                                console.error('[WEBHOOK ERROR] Failed to update MessageLog on button click:', err.message);
                            }
                        }

                        // Find or create Conversation
                        const [conversation, convCreated] = await findOrCreateRow(Conversation, {
                            where: { phoneNumber: contactWaId, userId },
                            defaults: {
                                phoneNumber: contactWaId,
                                contactName,
                                userId,
                                lastMessageAt: new Date(timestamp),
                                lastInboundMessageAt: new Date(timestamp),
                                unreadCount: 1,
                                lastMessage: messageBody
                            }
                        });

                        let isNewConversationWindow = false;

                        if (convCreated) {
                            isNewConversationWindow = true;
                            console.log(`[WEBHOOK] Created new conversation for ${contactWaId}`);
                        } else {
                            console.log(`[WEBHOOK] Updating existing conversation: ${conversation.id}`);
                            const lastInbound = new Date(conversation.lastInboundMessageAt).getTime();
                            if (timestamp - lastInbound > 24 * 60 * 60 * 1000) {
                                isNewConversationWindow = true;
                            }
                            conversation.lastMessageAt = new Date(timestamp);
                            conversation.lastInboundMessageAt = new Date(timestamp);
                            conversation.unreadCount += 1;
                            conversation.lastMessage = messageBody;
                            // Only fill in a missing name; never overwrite a name we already have
                            const cur = (conversation.contactName || '').trim();
                            const curIsPlaceholder = !cur || cur === 'Unknown' || cur === conversation.phoneNumber || /^\+?\d+$/.test(cur.replace(/[\s-]/g, ''));
                            if (contactName && curIsPlaceholder) conversation.contactName = contactName;
                            await conversation.save();
                        }

                        // Save message (deduplicated by messageId)
                        const [chatMessage, created] = await ChatMessage.findOrCreate({
                            where: { messageId },
                            defaults: {
                                conversationId: conversation.id,
                                messageId,
                                direction: 'INBOUND',
                                type: messageType,
                                body: messageBody,
                                status: 'delivered',
                                mediaUrl: downloadedMediaUrl,
                                timestamp: new Date(timestamp),
                                referral: referralData // CTWA: store ad referral data on the message
                            }
                        });

                        if (!created) {
                            console.log(`[WEBHOOK] Duplicate message ignored: ${messageId}`);
                            continue;
                        }

                        console.log(`[WEBHOOK] Message saved. Emitting new_message to owner room: ${userId} and team room: team_${userId}`);
                        try {
                            const io = getIo();
                            const convJson = conversation.toJSON ? conversation.toJSON() : conversation;
                            const msgJson = chatMessage.toJSON ? chatMessage.toJSON() : chatMessage;
                            // Emit to the owner's personal room (joined via join_waba / join_personal)
                            io.to(userId).emit('new_message', {
                                conversation: convJson,
                                message: msgJson
                            });
                            // Team members get the SAME feed but filtered + masked per their role
                            // and privacy policy (#4) — not a blanket team-room broadcast.
                            emitNewMessageToTeam(userId, { conversation: convJson, message: msgJson });
                        } catch (e) {
                            console.error('[WEBHOOK ERROR] Socket emit failed:', e.message);
                        }

                        // Mobile push (best-effort, not awaited)
                        pushToWorkspace(userId, {
                            // Unsaved senders have contactName 'Unknown': show their number, per each recipient's phone privacy
                            title: (privacy) => senderLabel(contactName, contactWaId, privacy),
                            body: messageType === 'text' ? (messageBody || 'New message') : `📎 ${messageType}`,
                            data: { type: 'new_message', conversationId: conversation.id },
                        });

                        // ------ CHECK MONTHLY LIMITS ------
                        let isLimitHit = false;
                        try {
                            // The sender's own 30-second limit cache (same number the send will be checked
                            // against), not a fresh User + plan read per inbound message.
                            const messageLimit = await require('../services/outbound/allowance').getMessageLimit(userId);
                            if (messageLimit !== -1) {
                                // messageLimit already includes purchased top-ups (getUserPlanLimits); adding them
                                // again here made the limit too generous (plan bug 5.6)
                                const totalLimit = messageLimit;
                                const sentThisMonth = await getMonthlyMessageCount(userId);
                                if (sentThisMonth >= totalLimit) {
                                    isLimitHit = true;
                                    console.log(`[WEBHOOK] User ${userId} hit message limit (${sentThisMonth}/${totalLimit}). Bot actions blocked.`);
                                    // Optional: Notify the user they hit the limit (throttle this so we don't spam them per-message)
                                    // A real impl might check if a notification was sent recently
                                }
                            }
                        } catch (limErr) {
                            console.error('[WEBHOOK ERROR] Failed to check limits:', limErr);
                        }

                        // ─── OPT-OUT / OPT-IN DETECTION ─────────────────────────────────────────
                        // Industry-standard keywords (STOP/UNSUBSCRIBE/CANCEL/END/QUIT)
                        // Also catches Meta's mandatory "Stop promotions" marketing opt-out button
                        {
                            const OPT_OUT_KEYWORDS = ['stop', 'unsubscribe', 'cancel', 'end', 'quit'];
                            const OPT_IN_KEYWORDS  = ['start', 'subscribe'];
                            const META_OPTOUT_BUTTON = 'stop promotions'; // Meta's built-in marketing opt-out

                            const normalizedBody = (messageBody || '').trim().toLowerCase();
                            // Strip punctuation to catch "Stop." or "Unsubscribe!"
                            const cleanBody = normalizedBody.replace(/[.,!?]/g, '').trim();
                            
                            const isOptOut = OPT_OUT_KEYWORDS.includes(cleanBody) || cleanBody === META_OPTOUT_BUTTON;
                            const isOptIn  = OPT_IN_KEYWORDS.includes(cleanBody);

                            const optSettings = await getEventSettings();
                            const optOutEnabled = optSettings?.whatsappAutomations?.optOutEnabled !== false; // default true

                            // ── Custom multilingual opt-out keywords (e.g. "रुको", "arret") ──────────
                            const customOptOutKw = (optSettings?.whatsappAutomations?.customOptOutKeywords || [])
                                .map(k => (k || '').trim().toLowerCase().replace(/[.,!?]/g, ''))
                                .filter(Boolean);
                            const isCustomOptOut = !isOptOut && !isOptIn && customOptOutKw.includes(cleanBody);
                            // ────────────────────────────────────────────────────────────────────────

                            if (optOutEnabled && (isOptOut || isOptIn || isCustomOptOut)) {
                                try {
                                    // Use phoneVariants so we find the contact regardless of
                                    // whether it was stored with or without a country code prefix.
                                    const optOutPhoneVars = phoneVariants(contactWaId);
                                    const effectiveIsOptOut = isOptOut || isCustomOptOut;
                                    const newStatus = effectiveIsOptOut ? 'Opted Out' : 'Active';
                                    const [contactToUpdate, optContactCreated] = await findOrCreateRow(Contact, {
                                        where: { phone: { [Op.in]: optOutPhoneVars }, userId },
                                        defaults: {
                                            phone: contactWaId,
                                            name: (value.contacts?.[0]?.profile?.name || '').trim() || contactWaId,
                                            userId,
                                            status: newStatus
                                        }
                                    });

                                    if (optContactCreated) {
                                        console.log(`[WEBHOOK][OPT] New Contact ${contactWaId} created as '${newStatus}'`);
                                    } else {
                                        await contactToUpdate.update({ status: newStatus });
                                        console.log(`[WEBHOOK][OPT] Contact ${contactWaId} → '${newStatus}' (keyword: "${cleanBody}"${isCustomOptOut ? ' [custom]' : ''})`);
                                    }

                                    // TRACK CAMPAIGN OPT-OUTS
                                    if (effectiveIsOptOut) {
                                        if (outboundContextId) {
                                            try {
                                                const outboundLog = await findLogByMessageId(outboundContextId);
                                                if (outboundLog && outboundLog.campaignId) {
                                                    const Message = require('../models/Message');
                                                    await Message.increment('optOutCount', { by: 1, where: { id: outboundLog.campaignId } });
                                                    console.log(`[WEBHOOK][OPT] Incremented optOutCount for campaign ${outboundLog.campaignId}`);
                                                }
                                            } catch (trackErr) {
                                                console.error('[WEBHOOK][OPT] Failed to track campaign opt-out count:', trackErr.message);
                                            }
                                        }
                                    }

                                    // Send acknowledgement reply using the free 24h conversation window (no template credits used)
                                    if (await getEventCreds()) {
                                        const automations = optSettings.whatsappAutomations || {};
                                        const defaultOptOutAck = "You've been unsubscribed from our messages. Reply START to re-subscribe at any time.";
                                        const defaultOptInAck  = "You've been re-subscribed! You'll receive our messages again. Reply STOP at any time to opt out.";
                                        const ackText = effectiveIsOptOut
                                            ? (automations.optOutAck || defaultOptOutAck)
                                            : (automations.optInAck  || defaultOptInAck);

                                        // Gateway blocks API-to-API numbers itself and records every outcome
                                        const ackSend = await outbound.sendMessage({
                                            ownerId: userId,
                                            source: 'opt_out_ack',
                                            to: contactWaId,
                                            payload: { type: 'text', text: { body: ackText } },
                                            refs: { conversationId: conversation?.id }
                                        });
                                        const ackBlocked = !ackSend.ok;
                                        if (ackSend.ok) console.log(`[WEBHOOK][OPT] Ack sent to ${contactWaId}: "${ackText.substring(0, 60)}..."`);
                                        else console.log(`[WEBHOOK][OPT] Ack not sent to ${contactWaId}: ${ackSend.error}`);

                                        // Save ack text to Live Inbox
                                        if (conversation) {
                                            const ackMessageId = ackSend.wamid || ('sys_ack_' + Date.now() + '_' + Math.random().toString(36).substr(2, 5));
                                            const ackChatMsg = await ChatMessage.create({
                                                conversationId: conversation.id,
                                                messageId: ackMessageId,
                                                direction: 'OUTBOUND',
                                                type: 'text',
                                                body: ackText,
                                                status: ackBlocked ? 'failed' : 'sent',
                                                errorMessage: ackBlocked ? (ackSend.errorCode === 'API_TO_API' ? API_TO_API_ERROR : ackSend.error) : null,
                                                source: 'auto_reply',
                                                timestamp: new Date()
                                            });
                                            
                                            // Update conversation last message
                                            conversation.lastMessageAt = new Date();
                                            conversation.lastMessage = ackText;
                                            await conversation.save();

                                            try {
                                                const io = getIo();
                                                const convJson = conversation.toJSON ? conversation.toJSON() : conversation;
                                                const msgJson = ackChatMsg.toJSON ? ackChatMsg.toJSON() : ackChatMsg;
                                                io.to(userId).emit('new_message', { conversation: convJson, message: msgJson });
                                                // Team members: filtered + masked per role/privacy (#4)
                                                emitNewMessageToTeam(userId, { conversation: convJson, message: msgJson });
                                            } catch(e) {
                                                console.error('[WEBHOOK ERROR] Socket emit failed for ack msg:', e.message);
                                            }
                                        }
                                    }
                                } catch (optErr) {
                                    console.error('[WEBHOOK][OPT] Opt-out/in handling failed (non-fatal):', optErr.message);
                                }
                                // Skip ALL further processing (FlowBot, auto-reply, etc.) for opt-out/opt-in messages
                                continue;
                            }
                        }

                            // ------ FLOWBOT EXECUTION LOGIC START ------
                            let flowHandled = false;
                            try {
                                const settings = await getEventSettings();
                                if (!isLimitHit && settings && (await getEventCreds())) {
                                    
                                    // 0. Check for EXACT trigger keyword match to auto-unpause bot
                                    let exactKeywordFlow = null;
                                    if (messageType === 'text' || messageType === 'button' || messageType === 'interactive') {
                                        const incomingText = (messageBody || '').trim().toLowerCase();
                                        exactKeywordFlow = await Flow.findOne({
                                            where: { 
                                                userId, 
                                                isActive: true, 
                                                // Case-insensitive query using LOWER
                                                [Sequelize.Op.and]: [
                                                    Sequelize.where(Sequelize.fn('LOWER', Sequelize.col('triggerKeyword')), incomingText)
                                                ]
                                            }
                                        });
                                    }

                                    if (exactKeywordFlow && conversation.botStatus === 'paused') {
                                        console.log(`[WEBHOOK] Exact keyword "${messageBody}" matched. Re-enabling bot.`);
                                        conversation.botStatus = 'active';
                                        await conversation.save();
                                        
                                        // Emit socket update to sync frontend UI
                                        try {
                                            getIo().to(userId).emit('conversation_bot_update', {
                                                conversationId: conversation.id,
                                                botStatus: 'active'
                                            });
                                        } catch (e) {}
                                    }

                                    if (conversation.botStatus !== 'paused') {
                                        // 1. Ensure we have the Contact
                                        // Use phoneVariants so inbound messages from a contact
                                        // stored without country code don't create a duplicate record.
                                        // e.g. stored "9876543210", Meta sends "919876543210" -> same person.
                                        const inboundPhoneVars = phoneVariants(contactWaId);
                                        // New contact messaging us — they're definitively on WhatsApp → 'Active'
                                        const [contact, contactCreated] = await findOrCreateRow(Contact, {
                                            where: { phone: { [Op.in]: inboundPhoneVars }, userId },
                                            defaults: {
                                                phone: contactWaId,
                                                name: contactName || contactWaId, // name is required; fall back to the number
                                                userId,
                                                status: 'Active', // Inbound message proves they're on WhatsApp
                                                // CTWA: stamp the ad source on the contact's first touch
                                                ctwaSource: referralData || null
                                            }
                                        });
                                        if (!contactCreated && contact.status !== 'Active' && contact.status !== 'Opted Out') {
                                            // Existing contact who messaged us — upgrade to 'Active'
                                            // (e.g., was 'New' or even 'Not on WhatsApp' but now proving they are on WA)
                                            // NOTE: 'Opted Out' contacts stay opted out unless they explicitly send an opt-in keyword.
                                            try {
                                                await contact.update({ status: 'Active' });
                                            } catch (statusErr) {
                                                console.error('[WEBHOOK] Failed to upgrade contact status to Active:', statusErr.message);
                                            }
                                        }

                                        // ── AUTO-TAGGING: only for brand-new contacts ──
                                        // (contactCreated, not contact.isNewRecord: Sequelize clears that flag once the
                                        // row is saved, so this never ran: plan bug 5.8)
                                        if (contactCreated) {
                                            applyAutoTags(contact, messageBody, true, referralData).catch(() => {});

                                            if (referralData) {
                                                console.log(`[WEBHOOK][CTWA] New contact ${contactWaId} attributed to Ad ID: ${referralData.source_id}`);

                                                // ── CTWA AUTO-REPLY: Fire instant welcome message within the 72h free window ──
                                                try {
                                                    const ctwaTemplate = settings?.ctwaAutoReplyTemplate;
                                                    const ctwaCreds = await getEventCreds();
                                                    if (ctwaTemplate && ctwaTemplate.enabled && ctwaTemplate.templateName && ctwaCreds) {
                                                        console.log(`[WEBHOOK][CTWA] Firing auto-reply template: "${ctwaTemplate.templateName}" to ${contactWaId}`);

                                                        const templateComponents = [];
                                                        if (ctwaTemplate.injectName) {
                                                            templateComponents.push({
                                                                type: 'body',
                                                                parameters: [{ type: 'text', text: contactName || 'there' }]
                                                            });
                                                        }

                                                        const ctwaAutoReplyPayload = {
                                                            messaging_product: 'whatsapp',
                                                            to: contactWaId,
                                                            type: 'template',
                                                            template: {
                                                                name: ctwaTemplate.templateName,
                                                                language: { code: ctwaTemplate.language || 'en' },
                                                                ...(templateComponents.length > 0 ? { components: templateComponents } : {})
                                                            }
                                                        };

                                                        const { sendWhatsAppAndLog } = require('../utils/whatsappSender');
                                                        const autoReplyRes = await sendWhatsAppAndLog({
                                                            userId: settings.userId,
                                                            metaPhoneNumberId: ctwaCreds.metaPhoneNumberId,
                                                            metaAccessToken: ctwaCreds.metaAccessToken,
                                                            toPhone: contactWaId,
                                                            type: 'template',
                                                            payload: ctwaAutoReplyPayload,
                                                            source: 'ctwa_welcome',
                                                            summaryBody: `Sent auto-reply template: ${ctwaTemplate.templateName}`
                                                        });

                                                        console.log(`[WEBHOOK][CTWA] Auto-reply sent. Message ID: ${autoReplyRes.data?.messages?.[0]?.id}`);
                                                    }
                                                } catch (ctwaAutoErr) {
                                                    console.error('[WEBHOOK][CTWA] Auto-reply failed (non-critical):', ctwaAutoErr.response?.data?.error?.message || ctwaAutoErr.message);
                                                }
                                            }
                                        }

                                    const runner = new FlowRunner(settings, conversation, userId, 'keyword');

                                    // 2. Check if user is PAUSED in an active flow (waiting for a button click)
                                    const activeState = await ContactFlowState.findOne({ where: { contactId: contact.id } });
                                    
                                    if (activeState) {
                                        console.log(`[WEBHOOK] Contact is in active flow state. FlowID: ${activeState.flowId}, NodeID: ${activeState.currentNodeId}`);
                                        const flow = await Flow.findOne({ where: { id: activeState.flowId, isActive: true } });
                                        
                                        if (flow) {
                                            // Find the paused node to check its type
                                            const pausedNode = flow.nodes.find(n => n.id === activeState.currentNodeId);
                                            
                                            // If paused on a locationNode, only resume when we receive a location message
                                            if (pausedNode && pausedNode.type === 'locationNode') {
                                                if (messageType === 'location') {
                                                    const loc = message.location || {};
                                                    // Store location data in flow variables for downstream nodes
                                                    const vars = { ...(activeState.variables || {}), 
                                                        last_location_lat: loc.latitude || 0, 
                                                        last_location_lng: loc.longitude || 0,
                                                        last_location_name: loc.name || '',
                                                        last_location_address: loc.address || ''
                                                    };
                                                    activeState.variables = vars;
                                                    await activeState.save();

                                                    const outgoingEdges = flow.edges.filter(e => e.source === activeState.currentNodeId);
                                                    if (outgoingEdges.length > 0) {
                                                        const nextNodeId = outgoingEdges[0].target;
                                                        flowHandled = true;
                                                        await runner.executeFlow(flow, contact.id, nextNodeId);
                                                    }
                                                } else {
                                                    // User sent something other than location — remind them
                                                    flowHandled = true; // Don't trigger other flows
                                                    const reminderText = pausedNode.data?.text || 'Please share your location to continue.';
                                                    await runner.sendWhatsAppLocationRequest(reminderText);
                                                }
                                            } else if (pausedNode && ['inputTextNode', 'inputDateNode', 'inputNumberNode'].includes(pausedNode.type)) {
                                                if (messageType === 'text') {
                                                    const textVal = messageBody.trim();
                                                    let isValid = true;
                                                    
                                                    if (pausedNode.type === 'inputNumberNode') {
                                                        const isNum = /^\d+$/.test(textVal);
                                                        const exactLength = pausedNode.data?.exactLength;
                                                        
                                                        if (!isNum) {
                                                            flowHandled = true;
                                                            isValid = false;
                                                            await runner.sendWhatsAppText('Please enter a valid number.');
                                                        } else if (exactLength && textVal.length !== exactLength) {
                                                            flowHandled = true;
                                                            isValid = false;
                                                            await runner.sendWhatsAppText(`Please enter exactly ${exactLength} digits.`);
                                                        }
                                                    }
                                                    
                                                    if (isValid) {
                                                        const vars = { ...(activeState.variables || {}) };
                                                        if (pausedNode.data?.variable) {
                                                            vars[pausedNode.data.variable] = textVal;
                                                        }
                                                        activeState.variables = vars;
                                                        await activeState.save();
                                                        
                                                        const outgoingEdges = flow.edges.filter(e => e.source === activeState.currentNodeId);
                                                        if (outgoingEdges.length > 0) {
                                                            const nextNodeId = outgoingEdges[0].target;
                                                            flowHandled = true;
                                                            await runner.executeFlow(flow, contact.id, nextNodeId);
                                                        }
                                                    }
                                                } else {
                                                    flowHandled = true;
                                                    await runner.sendWhatsAppText('Please reply with text to continue.');
                                                }
                                            } else if (pausedNode && pausedNode.type === 'aiNode') {
                                                // AI Node: re-execute the SAME node so Gemini gets the new message
                                                flowHandled = true;
                                                // Don't clear state — the AI node will re-save it after responding
                                                await runner.executeFlow(flow, contact.id, pausedNode.id);
                                            } else if (pausedNode && pausedNode.type === 'listNode') {
                                                // List Node: user made a selection from the interactive list
                                                if (messageType === 'interactive') {
                                                    // Extract the raw row ID from the WhatsApp payload (e.g. "row_2")
                                                    // The edge sourceHandle uses a dash format (e.g. "row-2"), so convert
                                                    const rawRowId = message.interactive?.list_reply?.id || '';
                                                    const sourceHandleId = rawRowId.replace('row_', 'row-');
                                                    const selectedTitle = messageBody.trim();

                                                    // Save the selected option text to the configured variable
                                                    const vars = { ...(activeState.variables || {}) };
                                                    if (pausedNode.data?.variable) {
                                                        vars[pausedNode.data.variable] = selectedTitle;
                                                    }
                                                    activeState.variables = vars;
                                                    await activeState.save();

                                                    // Find the edge that matches the selected row's sourceHandle
                                                    const allOutgoingEdges = flow.edges.filter(e => e.source === activeState.currentNodeId);
                                                    const matchedEdge = allOutgoingEdges.find(e => e.sourceHandle === sourceHandleId)
                                                                     || allOutgoingEdges[0]; // fallback to first edge

                                                    if (matchedEdge) {
                                                        const nextNodeId = matchedEdge.target;
                                                        flowHandled = true;
                                                        await runner.executeFlow(flow, contact.id, nextNodeId);
                                                    }
                                                } else {
                                                    // User sent something other than a list selection — re-send the list
                                                    flowHandled = true;
                                                    const sections = pausedNode.data?.sections || [];
                                                    const rows = sections[0]?.rows || [];
                                                    const title = pausedNode.data?.title || 'Select an Option';
                                                    const bodyText = pausedNode.data?.text || title;
                                                    if (rows.length > 0) await runner.sendWhatsAppList(bodyText, title, rows);
                                                }
                                            } else if (pausedNode && pausedNode.type === 'interactiveNode') {
                                                // Buttons Node: user clicked one of the 1-3 buttons
                                                if (messageType === 'interactive' && message.interactive?.type === 'button_reply') {
                                                    const rawBtnId = message.interactive?.button_reply?.id || ''; // "btn_0"
                                                    const sourceHandleId = rawBtnId.replace('btn_', 'btn-'); // "btn-0"
                                                    
                                                    const allOutgoingEdges = flow.edges.filter(e => e.source === activeState.currentNodeId);
                                                    const matchedEdge = allOutgoingEdges.find(e => e.sourceHandle === sourceHandleId);

                                                    if (matchedEdge) {
                                                        const nextNodeId = matchedEdge.target;
                                                        flowHandled = true;
                                                        await runner.executeFlow(flow, contact.id, nextNodeId);
                                                    }
                                                } else {
                                                    // User sent text instead of clicking a button — re-send the buttons
                                                    flowHandled = true;
                                                    const interpolatedText = await runner.interpolate(pausedNode.data?.text || '', contact.id);
                                                    await runner.sendWhatsAppButtons(interpolatedText, pausedNode.data?.buttons || []);
                                                }
                                            } else {
                                                // Generic flow resumption
                                                const outgoingEdges = flow.edges.filter(e => e.source === activeState.currentNodeId);
                                                if (outgoingEdges.length > 0) {
                                                    const nextNodeId = outgoingEdges[0].target;
                                                    flowHandled = true;
                                                    await runner.clearContactState(contact.id);
                                                    await runner.executeFlow(flow, contact.id, nextNodeId);
                                                }
                                            }
                                        } else {
                                            // Flow was disabled or deleted while they were paused
                                            await runner.clearContactState(contact.id);
                                        }
                                    }
                                    
                                    // 2b. Auto-Tag Engine: Evaluate rules against incoming message for existing contacts
                                    // (New contacts are handled inline at creation above)
                                    if (contact && !activeState) {
                                        applyAutoTags(contact, messageBody, false, referralData).catch(() => {});
                                    }

                                    // 3. If not in a running flow, check if message matches any Trigger Keywords
                                    if (!flowHandled && (messageType === 'text' || messageType === 'button' || messageType === 'interactive')) {
                                        const incomingText = messageBody.trim().toLowerCase();
                                        
                                        // Find active flows for this user where triggerKeyword matches OR isAny is true
                                        // Prefer exact keyword matches first
                                        let triggerFlow = await Flow.findOne({
                                            where: { 
                                                userId, 
                                                isActive: true,
                                                // Case-insensitive query using LOWER
                                                [Sequelize.Op.and]: [
                                                    Sequelize.where(Sequelize.fn('LOWER', Sequelize.col('triggerKeyword')), incomingText)
                                                ]
                                            }
                                        });

                                        if (!triggerFlow) {
                                            // Check 'isAny' trigger
                                            triggerFlow = await Flow.findOne({
                                                where: { userId, isActive: true, isAny: true }
                                            });
                                        }

                                        if (triggerFlow) {
                                            console.log(`[WEBHOOK] Trigger matched Flow: ${triggerFlow.name}`);
                                            flowHandled = true;
                                            // Create a new runner with the correct triggerType
                                            const matchedTriggerType = triggerFlow.isAny ? 'any' : 'keyword';
                                            const triggerRunner = new FlowRunner(settings, conversation, userId, matchedTriggerType);
                                            await triggerRunner.executeFlow(triggerFlow, contact.id, null);
                                        }
                                    }
                                    } // Close: if (conversation.botStatus !== 'paused')
                                }
                            } catch (flowErr) {
                                console.error('[WEBHOOK ERROR] FlowBot execution failed:', flowErr.message || flowErr);
                                if (flowErr.sql) console.error('[WEBHOOK ERROR] SQL Query involved:', flowErr.sql);
                            }
                            // ------ FLOWBOT EXECUTION LOGIC END ------

                            // ------ AUTO-REPLY LOGIC START ------
                            if (!isLimitHit && !flowHandled && isNewConversationWindow) {
                                try {
                                    const settings = await getEventSettings();
                                    if (settings && (await getEventCreds()) && settings.whatsappAutomations) {
                                        let replyText = null;
                                        const { welcomeMessage, offHoursMessage } = settings.whatsappAutomations;

                                        // Check Off-Hours first
                                        if (offHoursMessage?.enabled && offHoursMessage.text && Array.isArray(offHoursMessage.schedule)) {
                                            try {
                                                const userTime = new Date().toLocaleString("en-US", { timeZone: offHoursMessage.timezone || 'UTC' });
                                                const userDate = new Date(userTime);
                                                const currDay = userDate.getDay();
                                                const currHour = userDate.getHours();
                                                const currMin = userDate.getMinutes();

                                                const daySchedule = offHoursMessage.schedule.find(s => s.day === currDay);
                                                let isOffHours = true;
                                                // If enabled, it means there are business hours today
                                                if (daySchedule && daySchedule.enabled) {
                                                    const [startH, startM] = (daySchedule.startTime || '09:00').split(':').map(Number);
                                                    const [endH, endM] = (daySchedule.endTime || '17:00').split(':').map(Number);
                                                    const currentMins = currHour * 60 + currMin;
                                                    const startMins = startH * 60 + startM;
                                                    const endMins = endH * 60 + endM;
                                                    if (currentMins >= startMins && currentMins <= endMins) {
                                                        isOffHours = false;
                                                    }
                                                }

                                                if (isOffHours) {
                                                    replyText = offHoursMessage.text;
                                                }
                                                } catch (e) {
                                                    console.error('[WEBHOOK] Error calculating off-hours:', e);
                                                }
                                            }

                                            // If not off-hours (or off-hours disabled), check Welcome Message
                                            if (!replyText && welcomeMessage?.enabled && welcomeMessage.text) {
                                                replyText = welcomeMessage.text;
                                            }

                                        if (replyText && await senderIsApiNumber()) {
                                            // Not sent: show it in the inbox as failed with the reason
                                            console.log(`[WEBHOOK] Auto-reply not sent to ${contactWaId} — WhatsApp API number`);
                                            outbound.recordLocalFailure({ ownerId: userId, source: 'auto_reply', to: contactWaId, refs: { conversationId: conversation.id }, code: 'API_TO_API' });
                                            const outMsg = await ChatMessage.create({
                                                conversationId: conversation.id,
                                                messageId: null,
                                                direction: 'OUTBOUND',
                                                type: 'text',
                                                body: replyText,
                                                status: 'failed',
                                                errorMessage: API_TO_API_ERROR,
                                                source: 'auto_reply',
                                                timestamp: new Date()
                                            });
                                            conversation.lastMessage = replyText;
                                            conversation.lastMessageAt = new Date();
                                            await conversation.save();
                                            getIo().to(userId).emit('new_message', { conversation, message: outMsg });
                                        } else if (replyText) {
                                            console.log(`[WEBHOOK] Sending Auto-Reply to ${contactWaId}`);
                                            const metaPayload = {
                                                messaging_product: "whatsapp",
                                                recipient_type: "individual",
                                                to: contactWaId,
                                                type: "text",
                                                text: { preview_url: false, body: replyText }
                                            };

                                            // Make asynchronous call
                                            outbound.sendMessage({ ownerId: userId, source: 'auto_reply', to: contactWaId, payload: metaPayload, refs: { conversationId: conversation.id } }).then(r => r.data || { error: { message: r.error, code: r.errorCode } }).then(async metaRes => {
                                                if (metaRes.messages && metaRes.messages.length > 0) {
                                                    const outMsg = await ChatMessage.create({
                                                        conversationId: conversation.id,
                                                        messageId: metaRes.messages[0].id,
                                                        direction: 'OUTBOUND',
                                                        type: 'text',
                                                        body: replyText,
                                                        status: 'sent',
                                                        source: 'auto_reply',
                                                        timestamp: new Date()
                                                    });
                                                    conversation.lastMessage = replyText;
                                                    conversation.lastMessageAt = new Date();
                                                    await conversation.save();

                                                    // Tell frontend an automated outbound message was sent
                                                    getIo().to(userId).emit('new_message', { conversation, message: outMsg });
                                                } else {
                                                    console.error('[WEBHOOK] Auto-reply failed in Meta Graph API:', metaRes);
                                                }
                                            }).catch(err => console.error('[WEBHOOK] Auto-reply send promise failed:', err));
                                        }
                                    }
                                } catch (autoReplyErr) {
                                    console.error('[WEBHOOK ERROR] Auto-reply failure:', autoReplyErr);
                                }
                            }
                            // ------ AUTO-REPLY LOGIC END ------

                            // ------ PLUGIN HOOK: AI CHATBOT (Ongoing Chat Run) ------
                            try {
                                const settings = await getEventSettings();
                                if (!isLimitHit && !flowHandled && conversation.botStatus !== 'paused' && settings && (await getEventCreds()) && settings.whatsappAutomations) {
                                    
                                    // Check if user has ai_bot active
                                    let aiReplyText = null;
                                    // Bought or included in the live plan (utils/addonAccess.js). Hidden add-ons keep working.
                                    const aiAccess = await require('../utils/addonAccess').getAddonAccess(userId, 'ai_bot');
                                    const userAddon = aiAccess.userAddon;
                                    if (aiAccess.active) {
                                        if (await senderIsApiNumber()) {
                                            // Don't generate an AI reply (and spend tokens) that Meta would never deliver
                                            console.log(`[WEBHOOK-AI] Skipped for ${contactWaId} — WhatsApp API number`);
                                        } else {
                                            const aiBotPluginPath = path.join(__dirname, '../plugins/addon_ai_bot/index.js');
                                            if (fs.existsSync(aiBotPluginPath)) {
                                                const aiBot = require(aiBotPluginPath); // correct requiring
                                                if (typeof aiBot.processMessage === 'function') {
                                                    const aiResponse = await aiBot.processMessage(messageBody, userId, conversation.id, userAddon?.config || {}, settings);
                                                    if (aiResponse) {
                                                        aiReplyText = aiResponse;
                                                    }
                                                }
                                            }
                                        }
                                    }

                                    if (aiReplyText) {
                                        console.log(`[WEBHOOK-AI] Sending AI Reply to ${contactWaId}`);
                                        const metaPayload = {
                                            messaging_product: "whatsapp",
                                            recipient_type: "individual",
                                            to: contactWaId,
                                            type: "text",
                                            text: { preview_url: false, body: aiReplyText }
                                        };

                                        outbound.sendMessage({ ownerId: userId, source: 'ai_bot', to: contactWaId, payload: metaPayload, refs: { conversationId: conversation.id } }).then(r => r.data || { error: { message: r.error, code: r.errorCode } }).then(async metaRes => {
                                                if (metaRes.messages && metaRes.messages.length > 0) {
                                                const outMsg = await ChatMessage.create({
                                                    conversationId: conversation.id,
                                                    messageId: metaRes.messages[0].id,
                                                    direction: 'OUTBOUND',
                                                    type: 'text',
                                                    body: aiReplyText,
                                                    status: 'sent',
                                                    source: 'ai_bot',
                                                    timestamp: new Date()
                                                });
                                                conversation.lastMessage = aiReplyText;
                                                conversation.lastMessageAt = new Date();
                                                await conversation.save();

                                                getIo().to(userId).emit('new_message', { conversation, message: outMsg });
                                            } else {
                                                console.error('[WEBHOOK-AI] Auto-reply failed in Meta API:', metaRes);
                                            }
                                        }).catch(err => console.error('[WEBHOOK-AI] Auto-reply fetch error:', err));
                                    }
                                }
                            } catch (aiErr) {
                                console.error('[WEBHOOK ERROR] AI Bot Add-on Hook failed:', aiErr);
                            }
                            // ----------------------------------------
                        }
                    }
                }
            }


        if (statusErrors.length) {
            throw new Error(`${statusErrors.length} delivery status update(s) not saved; the event will be retried: ${statusErrors.join(' | ').slice(0, 500)}`);
        }
    } catch (error) {
        console.error('[WEBHOOK ERROR]', error);
        throw error; // surface to the durable inbox (#10) so the event is retried, never silently lost
    }
}

module.exports = router;
module.exports.processWhatsAppWebhook = processWhatsAppWebhook;
