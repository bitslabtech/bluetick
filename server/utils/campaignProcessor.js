const pLimit = require('p-limit');
const Message = require('../models/Message');
const MessageLog = require('../models/MessageLog');
const Contact = require('../models/Contact');
const Template = require('../models/Template');
const Conversation = require('../models/Conversation');
const { findOrCreateRow } = require('../utils/findOrCreateRow');
const ChatMessage = require('../models/ChatMessage');
const { getIo } = require('../socket');
const outbound = require('../services/outbound');
const { getUserPlanLimits, checkLimit, getMonthlyMessageCount } = require('../utils/planLimits');

const processCampaign = async (campaignId, isRecovery = false) => {
    try {
        console.log(`Starting processing for campaign ${campaignId}${isRecovery ? ' (RECOVERY MODE)' : ''}`);
        const message = await Message.findByPk(campaignId);
        if (!message) throw new Error('Campaign not found');

        const userId = message.userId;
        const settings = await require('../services/outbound/credentials').resolveSendSettings(userId); // WhatsappAccounts (Phase 5a.2)

        if (!settings || !settings.metaPhoneNumberId || !settings.metaAccessToken) {
            console.error(`Settings missing for user ${userId}`);
            await message.update({ status: 'FAILED' });
            return;
        }

        const template = await Template.findByPk(message.templateId);
        if (!template) {
            console.error(`Template ${message.templateId} not found`);
            await message.update({ status: 'FAILED' });
            return;
        }

        // Re-construct Recipients
        const { contactIds, manualRecipients, params } = message.targetConfig || {};

        let contacts = [];
        if (contactIds === 'all') {
            contacts = await Contact.findAll({
                where: { userId, status: { [require('sequelize').Op.notIn]: ['Not on WhatsApp', 'Opted Out'] } },
                attributes: ['id', 'name', 'phone', 'email', 'tags'],
                raw: true
            });
        } else if (Array.isArray(contactIds) && contactIds.length > 0) {
            contacts = await Contact.findAll({
                where: { id: contactIds, userId, status: { [require('sequelize').Op.notIn]: ['Not on WhatsApp', 'Opted Out'] } },
                attributes: ['id', 'name', 'phone', 'email', 'tags'],
                raw: true
            });
        }

        let adHoc = [];
        if (Array.isArray(manualRecipients) && manualRecipients.length > 0) {
            adHoc = manualRecipients.map(m => ({
                id: "temp_" + Date.now() + "_" + Math.random().toString(36).substr(2, 5),
                name: m.name || 'Guest',
                phone: m.phone,
                isTemp: true
            }));
        }

        const allTargets = [...contacts, ...adHoc];
        if (allTargets.length === 0) {
            console.log("No recipients found for campaign " + campaignId);
            await message.update({ status: 'COMPLETED' }); // Nothing to do
            return;
        }

        // --- Check message limit BEFORE sending ---
        const limits = await getUserPlanLimits(userId);
        const sentThisMonth = await getMonthlyMessageCount(userId);
        const projectedTotal = sentThisMonth + allTargets.length;
        if (limits.messageLimit !== -1 && projectedTotal > limits.messageLimit) {
            const remaining = Math.max(0, limits.messageLimit - sentThisMonth);
            console.error(`[CAMPAIGN] Message limit would be exceeded for user ${userId}. Limit: ${limits.messageLimit}, Sent: ${sentThisMonth}, Campaign needs: ${allTargets.length}, Remaining: ${remaining}`);
            await message.update({
                status: 'FAILED',
                errorMessage: `Monthly message limit exceeded. Your plan allows ${limits.messageLimit} messages/month. You've used ${sentThisMonth} and have ${remaining} remaining, but this campaign requires ${allTargets.length}.`
            });
            return;
        }

        // Update status to SENDING if starting now
        await message.update({ status: 'SENDING' });

        // ── Prepare Variables ──────────────────────────────────────────────────
        // FIX (#132012): Variables must be split by component — header vars go into
        // the header component, body vars go into the body component.
        // Previously ALL vars were extracted from body text only and sent as body
        // parameters, which caused a format mismatch when the template had a TEXT
        // header with its own {{variable}}.

        const userParams = params || {};
        const stdHeaderType = (template.headerType || '').toUpperCase();

        // Extract header variables (only relevant for TEXT headers with {{...}} placeholders)
        const headerVarMatches = (stdHeaderType === 'TEXT' && template.headerContent)
            ? (template.headerContent.match(/\{\{([^}]+)\}\}/g) || [])
            : [];
        const headerVariables = headerVarMatches.map(v => v.replace(/\{\{|\}\}/g, ''));

        // Extract body variables from template body content
        const bodyVarMatches = template.content.match(/\{\{([^}]+)\}\}/g) || [];
        const variables = bodyVarMatches.map(v => v.replace(/\{\{|\}\}/g, ''));

        console.log(`[CAMPAIGN:${campaignId}] Template debug →`,
            `name="${template.name}"`,
            `| headerType="${stdHeaderType}"`,
            `| headerVars=[${headerVariables.join(', ')}]`,
            `| bodyVars=[${variables.join(', ')}]`,
            `| userParamKeys=[${Object.keys(userParams).join(', ')}]`
        );

        // ── Dynamic field resolver ─────────────────────────────────────────────
        // If a param value starts with "__col__" it means the user picked a
        // contact column. The suffix is the field name. A matching
        // "__fallback__<varName>" key holds the text to use when the field is
        // blank for a given contact.
        const resolveParam = (varName, contact) => {
            const raw = userParams[varName] || '';
            if (!raw.startsWith('__col__')) return raw; // static text — pass through

            const colKey = raw.replace('__col__', '');
            const fallback = userParams[`__fallback__${varName}`] || 'Customer';

            let resolved = '';
            if (colKey === 'name')       resolved = contact.name || '';
            else if (colKey === 'first_name') resolved = (contact.name || '').split(' ')[0] || '';
            else if (colKey === 'phone') resolved = contact.phone || '';
            else if (colKey === 'email') resolved = contact.email || '';
            else if (colKey === 'tags')  resolved = (contact.tags || [])[0] || '';

            return resolved.trim() || fallback;
        };
        // ──────────────────────────────────────────────────────────────────────

        const limit = pLimit(5);

        // ── RECOVERY LOGIC ──
        let skipSet = new Set();
        if (isRecovery) {
            // Numbers this campaign already has a message for, from the outbound ledger (Phase 5e.2)
            skipSet = await require('../services/outbound/recipients').sentPhones(campaignId);
            console.log(`[RECOVERY] Campaign ${campaignId} already processed ${skipSet.size} contacts. Resuming remaining...`);
        }

        const CHUNK_SIZE = 100;

        for (let i = 0; i < allTargets.length; i += CHUNK_SIZE) {
            let chunk = allTargets.slice(i, i + CHUNK_SIZE);
            
            // Skip already processed contacts in recovery mode
            if (isRecovery) {
                chunk = chunk.filter(c => !skipSet.has(String(c.phone).replace(/\D/g, '')));
                if (chunk.length === 0) continue;
            }

            // Contact status changes collected for the whole chunk and written in two statements after it
            // (plan 7.2, Phase 3 batch 6), instead of one UPDATE per recipient. The message logs are still
            // written at once: Meta's delivered/read callbacks can arrive within a second and need them.
            const markActiveIds = [];
            const markNotOnWaIds = [];

            const sendPromises = chunk.map(contact => limit(async () => {
                try {
                    let phone = contact.phone.replace(/\D/g, '');

                    // FIX (#132012): Body parameters only contain BODY variables.
                    // Header variables are handled separately below in the TEXT header block.
                    const bodyParameters = variables.map(v => ({
                        type: "text",
                        text: resolveParam(v, contact)
                    }));

                    // Resolve header parameters (for TEXT headers with {{variables}})
                    const headerParameters = headerVariables.map(v => ({
                        type: "text",
                        text: resolveParam(v, contact)
                    }));

                    const payload = {
                        messaging_product: "whatsapp",
                        to: phone,
                        type: "template",
                        template: {
                            name: template.name,
                            language: { code: template.language }
                        }
                    };

                    // Build components based on template archetype
                    if (template.archetype === 'carousel' && Array.isArray(template.cards) && template.cards.length > 0) {
                        // Carousel template: build per-card components
                        const carouselCardComponents = template.cards.map((card, cardIndex) => {
                            const cardComps = [];

                            // Header (image/video media ID)
                            const headerMediaId = userParams[`card_${cardIndex}_headerMediaId`];
                            if (card.headerType && card.headerType !== 'NONE' && headerMediaId) {
                                const mediaType = card.headerType.toLowerCase(); // 'image' or 'video'
                                cardComps.push({
                                    type: 'header',
                                    parameters: [{
                                        type: mediaType,
                                        [mediaType]: { id: headerMediaId }
                                    }]
                                });
                            }

                            // Body variables (only include if there are actual variables)
                            const cardVars = (card.content ? (card.content.match(/\{\{([^}]+)\}\}/g) || []).map(v => v.replace(/\{\{|\}\}/g, '')) : []);
                            if (cardVars.length > 0) {
                                const bodyParams = cardVars.map(varName => {
                                    let value = userParams[`card_${cardIndex}_var_${varName}`] || '';
                                    if (!value && (varName === 'name' || varName.toLowerCase().includes('name'))) {
                                        value = contact.name || 'Customer';
                                    }
                                    return { type: 'text', text: value };
                                });
                                cardComps.push({
                                    type: 'body',
                                    parameters: bodyParams
                                });
                            }

                            // Buttons — index must be a STRING per Meta spec
                            if (card.buttons && card.buttons.length > 0) {
                                card.buttons.forEach((btn, btnIdx) => {
                                    if (btn.type === 'URL') {
                                        const overrideUrl = userParams[`card_${cardIndex}_btn_${btnIdx}_url`];
                                        const buttonComp = {
                                            type: 'button',
                                            sub_type: 'url',
                                            index: String(btnIdx)
                                        };
                                        if (overrideUrl) {
                                            buttonComp.parameters = [{ type: 'text', text: overrideUrl }];
                                        }
                                        cardComps.push(buttonComp);
                                    } else if (btn.type === 'QUICK_REPLY') {
                                        cardComps.push({
                                            type: 'button',
                                            sub_type: 'quick_reply',
                                            index: String(btnIdx),
                                            parameters: [{ type: 'payload', payload: btn.text || 'reply' }]
                                        });
                                    }
                                    // PHONE_NUMBER buttons need no runtime parameters
                                });
                            }

                            return { card_index: cardIndex, components: cardComps };
                        });

                        const components = [];
                        if (bodyParameters.length > 0) {
                            components.push({ type: 'body', parameters: bodyParameters });
                        }
                        components.push({
                            type: 'carousel',
                            cards: carouselCardComponents
                        });
                        payload.template.components = components;

                    } else {
                        // ── Standard template — build all applicable components ──────────────
                        const components = [];

                        // 1. Header component
                        //    Handles three cases:
                        //    a) IMAGE / VIDEO / DOCUMENT — uses a media ID uploaded at send-time
                        //    b) TEXT with {{variables}}  — FIX (#132012): was completely missing before
                        //    c) TEXT without variables   — static text, no runtime parameters needed
                        const stdHeaderMediaId = userParams['headerMediaId'];

                        if (stdHeaderMediaId && ['IMAGE', 'VIDEO', 'DOCUMENT'].includes(stdHeaderType)) {
                            // 1a. Media header
                            const mediaType = stdHeaderType.toLowerCase(); // 'image' | 'video' | 'document'
                            const mediaParam = { id: stdHeaderMediaId };
                            if (mediaType === 'document') {
                                // filename is optional but helpful; fall back to template name
                                mediaParam.filename = userParams['headerFilename'] || template.name || 'document';
                            }
                            components.push({
                                type: 'header',
                                parameters: [{ type: mediaType, [mediaType]: mediaParam }]
                            });
                            console.log(`[CAMPAIGN:${campaignId}] [${phone}] Header → ${stdHeaderType} media id=${stdHeaderMediaId}`);

                        } else if (stdHeaderType === 'TEXT' && headerParameters.length > 0) {
                            // 1b. TEXT header WITH dynamic variables — FIX (#132012)
                            //     Previously this block did not exist, causing Meta to receive
                            //     no header component when the template's header had {{variables}}.
                            components.push({
                                type: 'header',
                                parameters: headerParameters
                            });
                            console.log(`[CAMPAIGN:${campaignId}] [${phone}] Header → TEXT with ${headerParameters.length} variable(s):`,
                                headerParameters.map(p => `"${p.text}"`).join(', '));

                        } else if (stdHeaderType === 'TEXT') {
                            // 1c. TEXT header with no variables — static text, no component needed at runtime
                            console.log(`[CAMPAIGN:${campaignId}] [${phone}] Header → TEXT static (no runtime params needed)`);
                        }

                        // 2. Body component
                        if (bodyParameters.length > 0) {
                            // Sanity guard: warn if any param resolved to empty string (can cause #132012)
                            bodyParameters.forEach((p, i) => {
                                if (!p.text || p.text.trim() === '') {
                                    console.warn(`[CAMPAIGN:${campaignId}] [${phone}] WARN: Body param[${i}] (var "${variables[i]}") resolved to empty string. This may cause Meta #132012.`);
                                }
                            });
                            components.push({ type: 'body', parameters: bodyParameters });
                        }

                        // 3. Button components (URL dynamic suffix / QUICK_REPLY payload)
                        if (Array.isArray(template.buttons) && template.buttons.length > 0) {
                            template.buttons.forEach((btn, btnIdx) => {
                                if (btn.type === 'URL') {
                                    // Only include if a dynamic URL suffix was provided
                                    const overrideUrl = userParams[`btn_${btnIdx}_url`];
                                    if (overrideUrl) {
                                        components.push({
                                            type: 'button',
                                            sub_type: 'url',
                                            index: String(btnIdx),
                                            parameters: [{ type: 'text', text: overrideUrl }]
                                        });
                                    }
                                } else if (btn.type === 'QUICK_REPLY') {
                                    components.push({
                                        type: 'button',
                                        sub_type: 'quick_reply',
                                        index: String(btnIdx),
                                        parameters: [{ type: 'payload', payload: btn.text || 'reply' }]
                                    });
                                }
                                // PHONE_NUMBER / COPY_CODE buttons need no runtime parameters
                            });
                        }

                        if (components.length > 0) {
                            payload.template.components = components;
                        }

                        // Pre-send debug log — prints the full outgoing payload shape to server logs
                        console.log(`[CAMPAIGN:${campaignId}] [${phone}] Sending payload →`, JSON.stringify(payload, null, 2));
                    }

                    // Outbound gateway: ledger row, plan allowance (stops mid-campaign when the limit is hit),
                    // API-to-API guard, one Graph version
                    const sent = await outbound.sendMessage({
                        ownerId: userId,
                        source: 'campaign',
                        payload,
                        refs: { campaignId: message.id, contactId: contact.isTemp ? null : contact.id },
                        actorId: message.createdById || null,
                        credentials: { token: settings.metaAccessToken, phoneNumberId: settings.metaPhoneNumberId }
                    });
                    const metaRes = { ok: sent.ok };
                    const data = sent.ok ? sent.data : (sent.data?.error ? sent.data : { error: { message: sent.error, code: sent.errorCode } });

                    if (!metaRes.ok) {
                        const metaErrorMsg = data.error?.message || 'Meta API Error';
                        const metaErrorCode = data.error?.code;
                        const metaErrorSubCode = data.error?.error_subcode;

                        // ── Structured error log — visible only in server logs ─────────────────
                        console.error(`[CAMPAIGN:${campaignId}] ❌ Meta API Error for ${phone}`);
                        console.error(`[CAMPAIGN:${campaignId}]    Code       : ${metaErrorCode}`);
                        console.error(`[CAMPAIGN:${campaignId}]    Sub-code   : ${metaErrorSubCode || 'N/A'}`);
                        console.error(`[CAMPAIGN:${campaignId}]    Message    : ${metaErrorMsg}`);
                        console.error(`[CAMPAIGN:${campaignId}]    Full error : ${JSON.stringify(data.error, null, 2)}`);
                        console.error(`[CAMPAIGN:${campaignId}]    Payload sent ↓`);
                        console.error(JSON.stringify(payload, null, 2));

                        // Extra diagnostic for #132012 — Parameter format mismatch
                        if (metaErrorCode === 132012) {
                            console.error(`[CAMPAIGN:${campaignId}] ⚠️  ERROR #132012 DETECTED — Parameter format mismatch.`);
                            console.error(`[CAMPAIGN:${campaignId}]    This means the components/parameters sent at runtime do NOT match`);
                            console.error(`[CAMPAIGN:${campaignId}]    what was registered on Meta when the template was created.`);
                            console.error(`[CAMPAIGN:${campaignId}]    Template name    : "${template.name}"`);
                            console.error(`[CAMPAIGN:${campaignId}]    Template headerType : ${stdHeaderType}`);
                            console.error(`[CAMPAIGN:${campaignId}]    headerVariables  : [${headerVariables.join(', ')}]`);
                            console.error(`[CAMPAIGN:${campaignId}]    bodyVariables    : [${variables.join(', ')}]`);
                            console.error(`[CAMPAIGN:${campaignId}]    Resolved headerParameters :`, JSON.stringify(headerParameters));
                            console.error(`[CAMPAIGN:${campaignId}]    Resolved bodyParameters   :`, JSON.stringify(bodyParameters));
                            console.error(`[CAMPAIGN:${campaignId}]    → Check that the number of {{variables}} in your local template`);
                            console.error(`[CAMPAIGN:${campaignId}]      body/header matches exactly what was submitted to Meta.`);
                        }
                        // ──────────────────────────────────────────────────────────────────────

                        // Map Meta error codes to clear, user-friendly messages (shown in broadcast history UI)
                        const getFriendlyError = (code, rawMsg) => {
                            switch (code) {
                                case 132012: return 'Template parameter mismatch — variable count/format sent does not match Meta\'s registered template. Check template variables.';
                                case 131026: return 'Number is not on WhatsApp';
                                case 131009: return 'Invalid WhatsApp number';
                                case 131021: return 'Recipient opted out of messages';
                                case 131051: return 'Message type not supported for this recipient';
                                case 131008: return 'Required parameter missing';
                                case 131047: return 'Message failed — recipient not reachable';
                                case 131031: return 'Business account restricted by Meta';
                                case 130472: return 'Recipient is in a Meta A/B test — message not sent';
                                default:     return rawMsg || 'Message delivery failed';
                            }
                        };

                        await MessageLog.create({
                            campaignId: message.id,
                            contactId: contact.isTemp ? null : contact.id,
                            phone: contact.phone,
                            status: 'FAILED',
                            error: getFriendlyError(metaErrorCode, metaErrorMsg)
                        });

                        // 1a. If the error indicates the number is not on WhatsApp (131026) or invalid (131009),
                        //     mark the contact as 'Not on WhatsApp' in the database so we don't try again.
                        if (!contact.isTemp && contact.id) {
                            if (metaErrorCode === 131026 || metaErrorCode === 131009 || metaErrorMsg.toLowerCase().includes('not a valid whatsapp number')) {
                                markNotOnWaIds.push(contact.id);
                            }
                        }
                    } else {
                        const sentMessageId = sent.wamid;

                        // 1. Create Log (Analytics). Kept so the inbox payload below updates this row
                        // directly; before 13 Dec 2026 it was read back by messageId (plan 2.4).
                        const sentLog = await MessageLog.create({
                            campaignId: message.id,
                            contactId: contact.isTemp ? null : contact.id,
                            phone: contact.phone,
                            status: 'SENT',
                            messageId: sentMessageId,
                            metaTimestamp: Math.floor(Date.now() / 1000).toString()
                        });

                        // Same recipient fields on the ledger row (Phase 5e.1)
                        await require('../services/outbound/recipientExtras').mirror(
                            { outboundId: sent.outboundId, wamid: sentMessageId }, { metaTimestamp: sentLog.metaTimestamp });

                        // 1b. Flip contact status to 'Active' — Meta accepted the message,
                        //     confirming this is a valid WhatsApp number.
                        if (!contact.isTemp && contact.id) markActiveIds.push(contact.id);

                        // 2. Sync to Inbox (Conversation & ChatMessage)
                        try {
                            const now = new Date();
                            // Render full content by replacing variables
                            let fullBody = template.content;
                            variables.forEach(variableName => {
                                const val = resolveParam(variableName, contact);
                                fullBody = fullBody.replace(new RegExp(`\\{\\{${variableName}\\}\\}`, 'g'), val);
                            });

                            // Fallback if no variables found or content is empty
                            if (!fullBody) fullBody = `Template: ${template.name}`;

                            // Find or Create Conversation
                            const [conversation, convCreated] = await findOrCreateRow(Conversation, {
                                where: { phoneNumber: phone, userId },
                                defaults: {
                                    phoneNumber: phone,
                                    contactName: contact.name || 'Unknown',
                                    userId,
                                    lastMessage: fullBody,
                                    lastMessageAt: now,
                                    unreadCount: 0
                                }
                            });

                            if (!convCreated) {
                                conversation.lastMessage = fullBody;
                                conversation.lastMessageAt = now;
                                await conversation.save();
                            }

                            // Build rich templateData for Inbox rendering
                            let richTemplateComponents = [];
                            if (template.archetype === 'carousel' && Array.isArray(template.cards) && template.cards.length > 0) {
                                // Add body if exists
                                if (template.content) {
                                    richTemplateComponents.push({ type: 'BODY', text: fullBody });
                                }
                                // Build carousel component with cards in renderer-friendly format
                                richTemplateComponents.push({
                                    type: 'CAROUSEL',
                                    cards: template.cards.map((card, cardIndex) => {
                                        const cardComps = [];
                                        if (card.headerType && card.headerType !== 'NONE') {
                                            const headerComp = { type: 'HEADER', format: card.headerType };
                                            // Attach the locally-stored image URL so the inbox can display it
                                            const localUrl = userParams[`card_${cardIndex}_headerLocalUrl`];
                                            if (localUrl) headerComp.localUrl = localUrl;
                                            cardComps.push(headerComp);
                                        }
                                        if (card.content) {
                                            // Replace variables with actual values
                                            let cardBody = card.content;
                                            const cardVars = (card.content.match(/\{\{([^}]+)\}\}/g) || []).map(v => v.replace(/\{\{|\}\}/g, ''));
                                            cardVars.forEach(varName => {
                                                const cardParamKey = `card_${cardIndex}_var_${varName}`;
                                                const raw = userParams[cardParamKey] || '';
                                                const fallback = userParams[`__fallback__${cardParamKey}`] || varName;
                                                let val = raw;
                                                if (raw.startsWith('__col__')) {
                                                    val = resolveParam(cardParamKey, contact) || fallback;
                                                } else {
                                                    val = raw || fallback;
                                                }
                                                cardBody = cardBody.replace(new RegExp(`\\{\\{${varName}\\}\\}`, 'g'), val);
                                            });
                                            cardComps.push({ type: 'BODY', text: cardBody });
                                        }
                                        if (card.buttons && card.buttons.length > 0) {
                                            cardComps.push({ type: 'BUTTONS', buttons: card.buttons });
                                        }
                                        return { components: cardComps };
                                    })
                                });
                            } else {
                                // Standard template — include HEADER so inbox renders the media/text header
                                if (['IMAGE', 'VIDEO', 'DOCUMENT'].includes(stdHeaderType)) {
                                    const headerComp = { type: 'HEADER', format: stdHeaderType };
                                    const localUrl = userParams['headerLocalUrl'];
                                    if (localUrl) headerComp.localUrl = localUrl;
                                    richTemplateComponents.push(headerComp);
                                } else if (stdHeaderType === 'TEXT' && template.headerContent) {
                                    // Resolve any variables in the TEXT header for the inbox preview
                                    let hdrText = template.headerContent;
                                    headerVariables.forEach(vn => {
                                        hdrText = hdrText.replace(new RegExp(`\\{\\{${vn}\\}\\}`, 'g'), resolveParam(vn, contact));
                                    });
                                    richTemplateComponents.push({ type: 'HEADER', format: 'TEXT', text: hdrText });
                                }
                                if (template.content) richTemplateComponents.push({ type: 'BODY', text: fullBody });
                                // Add buttons if stored on template
                                if (template.buttons && template.buttons.length > 0) {
                                    richTemplateComponents.push({ type: 'BUTTONS', buttons: template.buttons });
                                }
                            }

                            // ── OPTION A: Do NOT push to Live Inbox yet ───────────────────────────
                            // The inbox only shows a message when Meta CONFIRMS delivery.
                            //   • 'delivered' webhook  → webhook.js creates the ChatMessage
                            //   • retry success        → retryProcessor.js creates the ChatMessage
                            //   • permanent failure    → no ChatMessage is ever created
                            // This matches industry-standard behaviour (AiSensy, Wati, Interakt).
                            //
                            // Cache the rich inbox payload on the MessageLog so that webhook.js
                            // can reconstruct the full inbox card on first delivery confirmation
                            // without needing to reload the template.
                            try {
                                const logForCache = sentLog;
                                if (logForCache) {
                                    const inboxPayload = JSON.stringify({
                                        fullBody,
                                        contactName: contact.name || 'Unknown',
                                        templateName: template.name,
                                        templateLanguage: template.language,
                                        richComponents: richTemplateComponents
                                    });
                                    await logForCache.update({ inboxPayload });
                                    await require('../services/outbound/recipientExtras').mirror(
                                        { outboundId: sent.outboundId, wamid: sentMessageId }, { inboxPayload });
                                }
                            } catch (cacheErr) {
                                // Non-fatal — webhook.js will fall back to a minimal card
                                console.warn('[CAMPAIGN INBOX CACHE] Could not cache inboxPayload:', cacheErr.message);
                            }

                        } catch (inboxErr) {
                            console.error('[CAMPAIGN INBOX SYNC] FAILED for phone:', phone, '| Error:', inboxErr.message, inboxErr.stack);
                            // Don't fail the whole send if inbox sync fails, but log it
                        }
                    }

                } catch (e) {
                    await MessageLog.create({
                        campaignId: message.id,
                        contactId: contact.isTemp ? null : contact.id,
                        phone: contact.phone,
                        status: 'FAILED',
                        error: e.message
                    });
                    await outbound.recordLocalFailure({
                        ownerId: userId, source: 'campaign', to: contact.phone, reason: e.message,
                        refs: { campaignId: message.id, contactId: contact.isTemp ? null : contact.id }
                    });
                }
            }));

            await Promise.all(sendPromises);

            // Non-fatal: a failure here never stops the campaign
            if (markNotOnWaIds.length) {
                try {
                    await Contact.update({ status: 'Not on WhatsApp' }, { where: { id: markNotOnWaIds } });
                    console.log(`[CAMPAIGN] ${markNotOnWaIds.length} contact(s) marked as Not on WhatsApp.`);
                } catch (statusErr) {
                    console.error('[CAMPAIGN] Failed to mark contacts as Not on WhatsApp:', statusErr.message);
                }
            }
            if (markActiveIds.length) {
                try {
                    await Contact.update(
                        { status: 'Active' },
                        { where: { id: markActiveIds, status: { [require('sequelize').Op.ne]: 'Active' } } }
                    );
                } catch (statusErr) {
                    console.error('[CAMPAIGN] Failed to update contact status to Active:', statusErr.message);
                }
            }
        }

        await message.update({ status: 'COMPLETED' });
        require('../services/outbound/campaignLive').notifyCampaign(message.userId, message.id);
        console.log(`Campaign ${campaignId} completed.`);

    } catch (err) {
        console.error(`Process Campaign Error [${campaignId}]:`, err);
    }
};

module.exports = processCampaign;
