/**
 * retryProcessor.js
 *
 * Handles retrying campaign messages (outbound ledger rows) that have status = 'retry_pending' and
 * whose retryAfter timestamp has passed.
 *
 * This is triggered by the scheduler (scheduler.js) every 30 minutes.
 *
 * Progressive retry schedule:
 *   Retry 1: fires +8h  after initial failure  (retryCount: 0 → 1, set by webhook.js)
 *   Retry 2: fires +16h after retry 1 fails    (retryCount: 1 → 2)
 *   Retry 3: fires +24h after retry 2 fails    (retryCount: 2 → 3)
 *   After 3 failures: permanently FAILED
 *
 * On success   : log → SENT, inbox + socket updated, contact → Active
 * Not sent     : contact opted out or is "Not on WhatsApp" since the first try → FAILED with that reason
 * On 131049    : schedule next retry (if retries remain) or → FAILED
 * On 131026    : contact → "Not on WhatsApp", log → FAILED
 * On other err : → FAILED permanently
 */

const { Op } = require('sequelize');
const pLimit = require('p-limit');
const { mirror } = require('../services/outbound/recipientExtras');
const { phoneVariants } = require('./normalizePhone');
const Message = require('../models/Message');
const Contact = require('../models/Contact');
const Template = require('../models/Template');
const Conversation = require('../models/Conversation');
const { findOrCreateRow } = require('../utils/findOrCreateRow');
const ChatMessage = require('../models/ChatMessage');
const { getIo } = require('../socket');
const outbound = require('../services/outbound');
const OutboundMessage = require('../models/OutboundMessage');
const { MAX_RETRIES, RETRY_DELAYS_HOURS } = require('./retryConfig'); // Bug #13 — single source of truth

/**
 * Checks whether the current moment falls inside the user's configured retry
 * delivery window. Returns { inWindow: true } when retries are allowed, or
 * { inWindow: false, nextOpen: Date } when they should be deferred.
 *
 * Uses Intl.DateTimeFormat so it is DST-safe and requires no extra packages.
 */
function getRetryWindowStatus(settings, now) {
    const rd = settings?.whatsappAutomations?.retryDelivery;
    if (!rd || rd.mode !== 'scheduled') return { inWindow: true };

    const tz = rd.timezone || 'UTC';
    const startTime = rd.startTime || '09:00';
    const endTime   = rd.endTime   || '21:00';

    const parts = new Intl.DateTimeFormat('en-US', {
        timeZone: tz, hour: '2-digit', minute: '2-digit', hour12: false
    }).formatToParts(now);

    const currentH    = parseInt(parts.find(p => p.type === 'hour').value, 10);
    const currentM    = parseInt(parts.find(p => p.type === 'minute').value, 10);
    const currentMins = currentH * 60 + currentM;

    const [startH, startM] = startTime.split(':').map(Number);
    const [endH,   endM]   = endTime.split(':').map(Number);
    const startMins = startH * 60 + startM;
    const endMins   = endH   * 60 + endM;

    if (currentMins >= startMins && currentMins < endMins) return { inWindow: true };

    // Minutes until window opens (today if before start, tomorrow if after end)
    const minsUntilOpen = currentMins < startMins
        ? startMins - currentMins
        : (24 * 60 - currentMins) + startMins;

    return { inWindow: false, nextOpen: new Date(now.getTime() + minsUntilOpen * 60 * 1000) };
}

const CONCURRENCY = 3;   // Low concurrency to avoid Meta rate limits during retries
const BATCH_LIMIT = 500; // Bug #10 — cap per-run to prevent memory overload on large platforms

// A due retry as the code below uses it, from its outbound-ledger row (Phase 5e.2b). The ledger rows are written by
// the gateway (markRetried, the new send) and by mirror(); `update()` only keeps this object current (the old
// MessageLogs row is no longer written, Phase 5e.3).
function retryJob(row) {
    const job = {
        id: row.id, ownerId: row.ownerId, campaignId: row.campaignId, phone: row.toPhone, contactId: row.contactId,
        retryCount: row.retryCount || 0, inboxPayload: row.inboxPayload, messageId: row.wamid, metaTimestamp: row.metaTimestamp,
    };
    job.update = async (patch) => { Object.assign(job, patch); };
    return job;
}

// The retry cannot be sent at all (campaign or template gone): the message fails and leaves the queue
async function failRetry(job, reason) {
    await OutboundMessage.update({ status: 'failed', errorReason: reason, retryAfter: null, failedAt: new Date() },
        { where: { id: job.id, status: 'retry_pending' } });
    try { require('../services/outbound/campaignLive').notifyCampaign(job.ownerId, job.campaignId); } catch (_) { /* live feed is optional */ }
}

// Why this retry must not go out, or null. A retry waits hours, and the customer may have opted out (or Meta may have
// reported the number as not on WhatsApp) since the first try. Also matched by phone: numbers typed into the campaign
// have no contactId, but an opt-out reply creates or marks the contact with that number.
async function stopReason(job, userId) {
    const who = [{ phone: { [Op.in]: phoneVariants(job.phone) } }];
    if (job.contactId) who.push({ id: job.contactId });
    const stopped = await Contact.findOne({
        where: { userId, status: { [Op.in]: ['Opted Out', 'Not on WhatsApp'] }, [Op.or]: who },
        attributes: ['status'], raw: true
    });
    if (!stopped) return null;
    return stopped.status === 'Opted Out' ? 'Retry cancelled: contact opted out' : 'Retry cancelled: number is not on WhatsApp';
}

async function processRetries() {
    try {
        const now = new Date();

        // Bug #10: Capped at BATCH_LIMIT + ordered oldest-due first
        // The queue is the ledger rows waiting for a retry (the unscoped model also loads the cached inbox card)
        const dueRows = await OutboundMessage.unscoped().findAll({
            where: {
                status: 'retry_pending',
                retryAfter: { [Op.lte]: now },
                campaignId: { [Op.ne]: null },
                source: { [Op.in]: ['campaign', 'campaign_retry'] }
            },
            limit: BATCH_LIMIT,
            order: [['retryAfter', 'ASC']]
        });
        const dueLogs = dueRows.map(retryJob);

        if (dueLogs.length === 0) {
            return; // Nothing to do — skip silently
        }

        console.log(`[RETRY PROCESSOR] Found ${dueLogs.length} due retry log(s). Processing...`);

        const limit = pLimit(CONCURRENCY);

        const retryPromises = dueLogs.map(log => limit(async () => {
            try {
                // --- Load parent campaign (Message) ---
                const campaign = await Message.findByPk(log.campaignId);
                if (!campaign) {
                    console.error(`[RETRY] Campaign ${log.campaignId} not found for log ${log.id}. Marking FAILED.`);
                    await log.update({ status: 'FAILED', error: 'Parent campaign not found during retry.' });
                    await failRetry(log, 'Parent campaign not found during retry.');
                    return;
                }

                const userId = campaign.userId;
                const { params } = campaign.targetConfig || {};

                // --- Opted out or not on WhatsApp since the first try: cancel ---
                const stop = await stopReason(log, userId);
                if (stop) {
                    console.log(`[RETRY] Log ${log.id}: ${stop}`);
                    await failRetry(log, stop);
                    return;
                }

                // --- Load settings ---
                const settings = await require('../services/outbound/credentials').resolveSendSettings(userId); // WhatsappAccounts (Phase 5a.2)
                if (!settings || !settings.metaAccessToken || !settings.metaPhoneNumberId) {
                    console.error(`[RETRY] Settings missing for user ${userId}. Skipping log ${log.id}.`);
                    return; // Don't permanently fail — settings might be misconfigured temporarily
                }

                // --- Delivery window check ---
                const { inWindow, nextOpen } = getRetryWindowStatus(settings, now);
                if (!inWindow) {
                    await log.update({ retryAfter: nextOpen });
                    await mirror({ wamid: log.messageId }, { retryAfter: nextOpen }); // ledger row too (Phase 5e.1)
                    console.log(`[RETRY] Log ${log.id} deferred — outside delivery window. Next attempt at ${nextOpen.toISOString()}`);
                    return;
                }

                // --- Load template ---
                const template = await Template.findByPk(campaign.templateId);
                if (!template) {
                    console.error(`[RETRY] Template ${campaign.templateId} not found. Marking log ${log.id} FAILED.`);
                    await log.update({ status: 'FAILED', error: 'Template not found during retry.' });
                    await failRetry(log, 'Template not found during retry.');
                    return;
                }

                // ── Load contact ──────────────────────────────────────────────────────
                let contact = { phone: log.phone, name: 'Customer', email: '', tags: [] };
                if (log.contactId) {
                    const dbContact = await Contact.findByPk(log.contactId, { attributes: ['id', 'name', 'phone', 'email', 'tags'], raw: true });
                    if (dbContact) contact = dbContact;
                }

                const phone = (log.phone || '').replace(/\D/g, '');
                const userParams = params || {};

                // ── Dynamic field resolver ────────────────────────────────────────────
                const resolveParam = (varName) => {
                    const raw = userParams[varName] || '';
                    if (!raw.startsWith('__col__')) return raw;
                    const colKey = raw.replace('__col__', '');
                    const fallback = userParams[`__fallback__${varName}`] || 'Customer';
                    let resolved = '';
                    if (colKey === 'name') resolved = contact.name || '';
                    else if (colKey === 'first_name') resolved = (contact.name || '').split(' ')[0] || '';
                    else if (colKey === 'phone') resolved = contact.phone || '';
                    else if (colKey === 'email') resolved = contact.email || '';
                    else if (colKey === 'tags') resolved = (contact.tags || [])[0] || '';
                    return resolved.trim() || fallback;
                };

                // ── Bug #1 FIX: Split header vars from body vars ──────────────────────
                // Previously ALL vars were pulled from template.content and sent as
                // body params, completely ignoring TEXT header {{variables}}.
                const stdHeaderType = (template.headerType || '').toUpperCase();

                const headerVarMatches = (stdHeaderType === 'TEXT' && template.headerContent)
                    ? (template.headerContent.match(/\{\{([^}]+)\}\}/g) || [])
                    : [];
                const headerVariables = headerVarMatches.map(v => v.replace(/\{\{|\}\}/g, ''));

                const bodyVarMatches = (template.content || '').match(/\{\{([^}]+)\}\}/g) || [];
                const variables = bodyVarMatches.map(v => v.replace(/\{\{|\}\}/g, ''));

                const headerParameters = headerVariables.map(v => ({ type: 'text', text: resolveParam(v) }));
                const bodyParameters = variables.map(v => ({ type: 'text', text: resolveParam(v) }));

                console.log(`[RETRY] [${log.id}] [${phone}] tpl="${template.name}" hdrType=${stdHeaderType} hdrVars=[${headerVariables.join(',')}] bodyVars=[${variables.join(',')}]`);

                // ── Build Meta API payload ────────────────────────────────────────────
                const payload = {
                    messaging_product: 'whatsapp',
                    to: phone,
                    type: 'template',
                    template: { name: template.name, language: { code: template.language } }
                };

                // Bug #5 — Carousel archetype needs per-card component builder
                if (template.archetype === 'carousel' && Array.isArray(template.cards) && template.cards.length > 0) {
                    const carouselCards = template.cards.map((card, cardIndex) => {
                        const cardComps = [];
                        const cardHeaderId = userParams[`card_${cardIndex}_headerMediaId`];
                        if (card.headerType && card.headerType !== 'NONE' && cardHeaderId) {
                            const mt = card.headerType.toLowerCase();
                            cardComps.push({ type: 'header', parameters: [{ type: mt, [mt]: { id: cardHeaderId } }] });
                        }
                        const cardVars = card.content
                            ? (card.content.match(/\{\{([^}]+)\}\}/g) || []).map(v => v.replace(/\{\{|\}\}/g, ''))
                            : [];
                        if (cardVars.length > 0) {
                            cardComps.push({
                                type: 'body', parameters: cardVars.map(vn => {
                                    let val = userParams[`card_${cardIndex}_var_${vn}`] || '';
                                    if (!val && (vn === 'name' || vn.toLowerCase().includes('name'))) val = contact.name || 'Customer';
                                    return { type: 'text', text: val };
                                })
                            });
                        }
                        if (card.buttons && card.buttons.length > 0) {
                            card.buttons.forEach((btn, bi) => {
                                if (btn.type === 'URL') {
                                    const ov = userParams[`card_${cardIndex}_btn_${bi}_url`];
                                    const bc = { type: 'button', sub_type: 'url', index: String(bi) };
                                    if (ov) bc.parameters = [{ type: 'text', text: ov }];
                                    cardComps.push(bc);
                                } else if (btn.type === 'QUICK_REPLY') {
                                    cardComps.push({ type: 'button', sub_type: 'quick_reply', index: String(bi), parameters: [{ type: 'payload', payload: btn.text || 'reply' }] });
                                }
                            });
                        }
                        return { card_index: cardIndex, components: cardComps };
                    });
                    const comps = [];
                    if (bodyParameters.length > 0) comps.push({ type: 'body', parameters: bodyParameters });
                    comps.push({ type: 'carousel', cards: carouselCards });
                    payload.template.components = comps;

                } else {
                    // ── Standard template — build header + body + buttons ─────────────
                    const components = [];

                    // 1. Header
                    const stdHeaderMediaId = userParams['headerMediaId'];
                    if (stdHeaderMediaId && ['IMAGE', 'VIDEO', 'DOCUMENT'].includes(stdHeaderType)) {
                        // 1a. Media header (Bug #2)
                        const mediaType = stdHeaderType.toLowerCase();
                        const mediaParam = { id: stdHeaderMediaId };
                        if (mediaType === 'document') mediaParam.filename = userParams['headerFilename'] || template.name || 'document';
                        components.push({ type: 'header', parameters: [{ type: mediaType, [mediaType]: mediaParam }] });
                        console.log(`[RETRY] [${phone}] Header → ${stdHeaderType} media id=${stdHeaderMediaId}`);
                    } else if (stdHeaderType === 'TEXT' && headerParameters.length > 0) {
                        // 1b. TEXT header with variables (Bug #1)
                        components.push({ type: 'header', parameters: headerParameters });
                        console.log(`[RETRY] [${phone}] Header → TEXT vars: ${headerParameters.map(p => `"${p.text}"`).join(', ')}`);
                    } else if (stdHeaderType === 'TEXT') {
                        // 1c. Static TEXT header — no runtime component needed
                        console.log(`[RETRY] [${phone}] Header → TEXT static`);
                    }

                    // 2. Body
                    if (bodyParameters.length > 0) {
                        bodyParameters.forEach((p, i) => {
                            if (!p.text || p.text.trim() === '') {
                                console.warn(`[RETRY] [${phone}] WARN: body param[${i}] ("${variables[i]}") resolved to empty string — may cause #132012`);
                            }
                        });
                        components.push({ type: 'body', parameters: bodyParameters });
                    }

                    // 3. Buttons (Bug #2)
                    if (Array.isArray(template.buttons) && template.buttons.length > 0) {
                        template.buttons.forEach((btn, bi) => {
                            if (btn.type === 'URL') {
                                const ov = userParams[`btn_${bi}_url`];
                                if (ov) components.push({ type: 'button', sub_type: 'url', index: String(bi), parameters: [{ type: 'text', text: ov }] });
                            } else if (btn.type === 'QUICK_REPLY') {
                                components.push({ type: 'button', sub_type: 'quick_reply', index: String(bi), parameters: [{ type: 'payload', payload: btn.text || 'reply' }] });
                            }
                        });
                    }

                    if (components.length > 0) payload.template.components = components;
                }

                console.log(`[RETRY] [${log.id}] Firing retry #${log.retryCount} →`, JSON.stringify(payload, null, 2));

                // --- Fire the retry to Meta API ---
                // The earlier attempt(s) for this recipient are superseded: only the newest counts
                await outbound.markRetried({ campaignId: log.campaignId, toPhone: String(phone).replace(/\D/g, '') });
                const sent = await outbound.sendMessage({
                    ownerId: userId,
                    source: 'campaign_retry',
                    payload,
                    refs: { campaignId: log.campaignId, contactId: log.contactId || null },
                    credentials: { token: settings.metaAccessToken, phoneNumberId: settings.metaPhoneNumberId }
                });
                // The retry is a new ledger row: it carries this recipient's retry fields (Phase 5e.1)
                const retriesBefore = log.retryCount || 0;
                const cardBefore = log.inboxPayload;
                const carry = (extra) => mirror({ outboundId: sent.outboundId, wamid: sent.wamid },
                    { retryCount: retriesBefore, inboxPayload: cardBefore, ...extra });
                const metaRes = { ok: sent.ok };
                const data = sent.ok ? sent.data : (sent.data?.error ? sent.data : { error: { message: sent.error, code: sent.errorCode } });

                if (metaRes.ok) {
                    // ✅ SUCCESS — message accepted by Meta
                    const sentMessageId = sent.wamid;
                    console.log(`[RETRY] ✅ Success for log ${log.id} (phone: ${phone}). New Meta msgId: ${sentMessageId}`);

                    await log.update({
                        status: 'SENT',
                        messageId: sentMessageId || log.messageId,
                        retryAfter: null,
                        error: null,
                        metaTimestamp: Math.floor(Date.now() / 1000).toString()
                    });
                    await carry({ retryAfter: null, metaTimestamp: log.metaTimestamp });

                    // Bug #4 FIX: Removed Message.increment({ sentCount }) — it was a no-op
                    // because the API calculates sentCount directly from the outbound ledger.

                    // Bug #8 FIX: Mark contact as Active on retry success (only a 'New' one: never undo
                    // 'Opted Out' or 'Not on WhatsApp', which may have been set since the first try)
                    if (log.contactId) {
                        try {
                            const [marked] = await Contact.update({ status: 'Active' }, { where: { id: log.contactId, status: 'New' } });
                            if (marked) console.log(`[RETRY] Contact ${log.contactId} marked Active after retry success.`);
                        } catch (contactErr) {
                            console.error(`[RETRY] Failed to mark contact Active:`, contactErr.message);
                        }
                    }

                    // ── Sync to Inbox (Conversation + ChatMessage) ────────────────────
                    try {
                        const nowTs = new Date();

                        // Build human-readable message body with variables substituted
                        let fullBody = template.content || '';
                        variables.forEach(varName => {
                            const val = resolveParam(varName);
                            fullBody = fullBody.replace(new RegExp(`\\{\\{${varName}\\}\\}`, 'g'), val);
                        });
                        // Also substitute header variables in preview if TEXT header
                        let headerPreview = '';
                        if (stdHeaderType === 'TEXT' && template.headerContent) {
                            headerPreview = template.headerContent;
                            headerVariables.forEach(varName => {
                                const val = resolveParam(varName);
                                headerPreview = headerPreview.replace(new RegExp(`\\{\\{${varName}\\}\\}`, 'g'), val);
                            });
                        }
                        if (!fullBody) fullBody = headerPreview || `Template: ${template.name}`;

                        // Find or create Conversation
                        const [conversation, convCreated] = await findOrCreateRow(Conversation, {
                            where: { phoneNumber: phone, userId },
                            defaults: {
                                phoneNumber: phone,
                                contactName: contact.name || 'Unknown',
                                userId,
                                lastMessage: fullBody,
                                lastMessageAt: nowTs,
                                unreadCount: 0
                            }
                        });
                        if (!convCreated) {
                            conversation.lastMessage = fullBody;
                            conversation.lastMessageAt = nowTs;
                            await conversation.save();
                        }

                        // Build rich component data for template preview in inbox
                        // NOTE: inbox renderer reads `header.format` (not `header.mediaType`) and `header.localUrl`
                        const richComponents = [];
                        if (stdHeaderType === 'TEXT' && headerPreview) {
                            richComponents.push({ type: 'HEADER', format: 'TEXT', text: headerPreview });
                        } else if (['IMAGE', 'VIDEO', 'DOCUMENT'].includes(stdHeaderType)) {
                            const headerComp = { type: 'HEADER', format: stdHeaderType };
                            // Include the locally-stored file URL so the inbox can render the actual media
                            // (stored as 'headerLocalUrl' in campaign params by CampaignStep3 uploader)
                            const localUrl = userParams['headerLocalUrl'];
                            if (localUrl) headerComp.localUrl = localUrl;
                            richComponents.push(headerComp);
                        }
                        if (template.content) richComponents.push({ type: 'BODY', text: fullBody });
                        if (template.buttons && template.buttons.length > 0) richComponents.push({ type: 'BUTTONS', buttons: template.buttons });

                        // ── OPTION A: Always create a fresh ChatMessage on retry success ──────────
                        // Under Option A, campaignProcessor never writes to the inbox, so there
                        // is never an existing ChatMessage to update. We always create one here.
                        const chatMsg = await ChatMessage.create({
                            conversationId: conversation.id,
                            messageId: sentMessageId,
                            direction: 'OUTBOUND',
                            type: 'template',
                            body: fullBody,
                            templateData: { name: template.name, language: template.language, components: richComponents },
                            status: 'sent',
                            source: 'campaign',
                            timestamp: nowTs
                        });
                        console.log(`[RETRY INBOX] Created ChatMessage for phone: ${phone} after successful retry.`);

                        // Real-time socket push
                        try {
                            getIo().to(userId).emit('new_message', { conversation, message: chatMsg });
                        } catch (wsErr) {
                            console.error('[RETRY INBOX] Socket emit failed:', wsErr.message);
                        }

                    } catch (inboxErr) {
                        console.error('[RETRY INBOX] Failed to sync inbox for phone:', phone, inboxErr.message);
                    }

                } else {
                    // ❌ Meta returned an error
                    const errCode = data.error?.code;
                    const errMsg = data.error?.message || 'Meta API Error during retry';

                    console.error(`[RETRY] ❌ Meta error for log ${log.id} [${phone}]: code=${errCode} msg="${errMsg}"`);
                    console.error(`[RETRY]    Payload that failed:`, JSON.stringify(payload, null, 2));

                    if (errCode === 131049) {
                        // Frequency cap still active — schedule the NEXT retry if attempts remain
                        const currentRetryCount = log.retryCount || 0;
                        if (currentRetryCount < MAX_RETRIES) {
                            // Use currentRetryCount as delay index (it was already incremented by
                            // webhook/previous retryProcessor run, so it correctly maps to next slot)
                            const delayHours = RETRY_DELAYS_HOURS[currentRetryCount] || RETRY_DELAYS_HOURS[RETRY_DELAYS_HOURS.length - 1];
                            const retryAfter = new Date(Date.now() + delayHours * 60 * 60 * 1000);
                            if (sent.outboundId) await OutboundMessage.update({ status: 'retry_pending' }, { where: { id: sent.outboundId, status: 'failed' } });
                            await log.update({
                                status: 'RETRY_PENDING',
                                retryCount: currentRetryCount + 1,
                                retryAfter,
                                errorCode: 131049,
                                error: `Retry attempt ${currentRetryCount + 1}/${MAX_RETRIES} scheduled in ${delayHours}h. (131049)`
                            });
                            await carry({ retryCount: currentRetryCount + 1, retryAfter });
                            console.log(`[RETRY] 131049 still active for log ${log.id}. Scheduled retry ${currentRetryCount + 1}/${MAX_RETRIES} in ${delayHours}h at ${retryAfter.toISOString()}`);
                        } else {
                            // All retries exhausted — permanently fail
                            await log.update({
                                status: 'FAILED',
                                retryAfter: null,
                                errorCode: 131049,
                                error: `Your contact's daily limit reached. All ${MAX_RETRIES} retries failed. (131049)`
                            });
                            await carry({ retryAfter: null });
                            console.log(`[RETRY] All ${MAX_RETRIES} retries exhausted for log ${log.id}. Permanently FAILED.`);
                        }

                    } else if (errCode === 131026) {
                        // Bug #9 FIX: 131026 = recipient not on WhatsApp — mark contact permanently
                        console.log(`[RETRY] 131026 for log ${log.id} — marking contact as "Not on WhatsApp"`);
                        try {
                            // The ledger keeps digits only; contacts may be saved with or without a country code or '+'
                            await Contact.update(
                                { status: 'Not on WhatsApp' },
                                { where: { phone: { [Op.in]: phoneVariants(log.phone) }, userId } }
                            );
                        } catch (contactErr) {
                            console.error(`[RETRY] Failed to update contact status:`, contactErr.message);
                        }
                        await log.update({
                            status: 'FAILED',
                            retryAfter: null,
                            errorCode: 131026,
                            error: 'Number not registered on WhatsApp. (131026)'
                        });
                        await carry({ retryAfter: null });

                    } else {
                        // Any other error — don't retry, permanently fail
                        const friendlyErrors = {
                            131009: 'WhatsApp rejected this number — may be invalid. (131009)',
                            131021: 'WhatsApp: contact has opted out of business messages. (131021)',
                            131051: 'WhatsApp: message type not supported for this contact. (131051)',
                            131008: 'WhatsApp rejected — missing required template field. (131008)',
                            131047: 'WhatsApp: contact temporarily unreachable. (131047)',
                            131031: 'Meta restricted your business account — check Business Manager. (131031)',
                            130472: 'WhatsApp excluded this contact via Meta A/B test. (130472)',
                            132012: 'WhatsApp rejected — template variable count mismatch. (132012)'
                        };
                        await log.update({
                            status: 'FAILED',
                            retryAfter: null,
                            errorCode: errCode || null,
                            error: friendlyErrors[errCode] || errMsg
                        });
                        await carry({ retryAfter: null });
                        console.error(`[RETRY] Non-retryable error ${errCode} for log ${log.id}. Permanently FAILED.`);
                    }
                }

            } catch (logErr) {
                console.error(`[RETRY PROCESSOR] Unhandled error for log ${log.id}:`, logErr.message, logErr.stack);
                // Don't crash the whole batch — just log and continue
            }
        }));

        await Promise.all(retryPromises);
        console.log(`[RETRY PROCESSOR] Batch complete. Processed ${dueLogs.length} log(s).`);

    } catch (err) {
        console.error('[RETRY PROCESSOR] Fatal error in processRetries():', err.message, err.stack);
    }
}

module.exports = { processRetries };
