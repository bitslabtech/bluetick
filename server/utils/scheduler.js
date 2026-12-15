const Message = require('../models/Message');
const { Op } = require('sequelize');
const QuickReply = require('../models/QuickReply');
const Label = require('../models/Label');
const Group = require('../models/Group');
const Flow = require('../models/Flow');
const Vcard = require('../models/Vcard');
const WaStore = require('../models/WaStore');
const User = require('../models/User');
const processCampaign = require('./campaignProcessor');
const { processRetries } = require('./retryProcessor');
// Every recurring job runs through heartbeat.every() so the health page can see when it last ran.
// A job that catches its own errors re-throws them so the failure is recorded too.
const { every } = require('../services/health/heartbeat');
const rethrow = (tag) => (err) => { console.error(tag, err.message); throw err; };

/**
 * Prune expired tags from contacts.
 * Reads the tagExpiry JSONB map and removes any tags whose expiry timestamp has passed.
 * This runs on a background schedule so it's non-blocking and efficient.
 */
async function pruneExpiredTags() {
    try {
        const Contact = require('../models/Contact');
        const { forEachBatch } = require('./forEachBatch');
        const now = new Date();
        let pruned = 0;
        let touched = 0;

        // Batched (#48): contacts with a tag expiry are read a few hundred at a time.
        await forEachBatch(Contact, {
            where: { tagExpiry: { [Op.not]: null } },
            attributes: ['id', 'tags', 'tagExpiry']
        }, async (contacts) => {
            for (const contact of contacts) {
                const expiry = contact.tagExpiry || {};
                const expiredTags = Object.keys(expiry).filter(tag => new Date(expiry[tag]) <= now);
                if (expiredTags.length === 0) continue;

                // Remove expired tags from the tags array
                const updatedTags = (contact.tags || []).filter(t => !expiredTags.includes(t));
                // Remove expired entries from the tagExpiry map
                const updatedExpiry = { ...expiry };
                for (const t of expiredTags) delete updatedExpiry[t];

                await contact.update({
                    tags: updatedTags,
                    tagExpiry: Object.keys(updatedExpiry).length > 0 ? updatedExpiry : null
                });
                pruned += expiredTags.length;
                touched += 1;
            }
        });

        if (pruned > 0) {
            console.log(`[AutoTagger] Pruned ${pruned} expired tag(s) from ${touched} contact(s).`);
        }
    } catch (err) {
        console.error('[AutoTagger] pruneExpiredTags error:', err.message);
    }
}

/**
 * Store abandoned-cart reminders and auto-tag expiry, every 10 minutes for every account.
 * Until 13 Dec 2026 these ran inside the expiry & quota job after its "is a linked admin set and is
 * an alert template on" checks, so on most setups they never ran (plan bug 5.11).
 */
async function runCartRemindersAndTagExpiry() {
    const now = new Date();
    // ==========================================
    // 3. ABANDONED CART RECOVERY (WaStore)
    // ==========================================
    try {
        const WaOrder = require('../models/WaOrder');
        const WaStore = require('../models/WaStore');
        const axios = require('axios');

        // Only orders that can still get a reminder: stores with reminders on and a template,
        // placed 1 hour to 7 days ago (utils/abandonedCartQuery.js, plan bug 5.19). The per-store
        // delay is checked below.
        const { dueAbandonedCartWhere } = require('./abandonedCartQuery');
        const abandonedOrders = await WaOrder.findAll({ where: dueAbandonedCartWhere(now) });

        // Each store and its owner read once per run, not once per order (plan section 4)
        const storeById = new Map();
        const ownerExists = new Map();
        for (const order of abandonedOrders) {
            if (!order.customerPhone) continue;

            if (!storeById.has(order.storeId)) storeById.set(order.storeId, await WaStore.findByPk(order.storeId));
            const store = storeById.get(order.storeId);
            if (!store) continue;

            // ── Check per-store config ────────────────────────────────
            const cartConfig = store.abandonedCartConfig || {};
            if (!cartConfig.enabled) continue; // Store owner disabled it

            const delayHours = Math.max(1, parseInt(cartConfig.delayHours) || 2);
            const requiredMs = delayHours * 60 * 60 * 1000;
            const orderAge = now.getTime() - new Date(order.createdAt).getTime();
            if (orderAge < requiredMs) continue; // Not old enough yet per this store's setting

            if (!ownerExists.has(store.userId)) {
                const owner = await User.findByPk(store.userId, { attributes: ['id'] });
                ownerExists.set(store.userId, owner
                    ? !!(await require('../services/outbound/credentials').resolveCredentials(owner.id))
                    : false);
            }
            if (ownerExists.get(store.userId)) {
                let phone = order.customerPhone.replace(/\D/g, '');
                const storeUrl = process.env.FRONTEND_URL
                    ? `${process.env.FRONTEND_URL}/store/${store.slug}`
                    : `http://localhost:5173/store/${store.slug}`;

                try {
                    // ── Only send if a WhatsApp template is configured ───
                    if (!cartConfig.templateName) {
                        console.log(`[ABANDONED CART] Skipping order ${order.orderNumber} — no template configured for store ${store.slug}`);
                        continue;
                    }

                    const { sendWhatsAppAndLog } = require('./whatsappSender');
                    await sendWhatsAppAndLog({
                        userId: store.userId,
                        source: 'store_cart',
                        refs: { refType: 'order', refId: order.id },
                        toPhone: phone,
                        type: 'template',
                        payload: {
                            messaging_product: 'whatsapp',
                            to: phone,
                            type: 'template',
                            template: {
                                name: cartConfig.templateName,
                                language: { code: 'en' },
                                components: [
                                    {
                                        type: 'body',
                                        parameters: [
                                            { type: 'text', text: order.customerName || 'there' },
                                            { type: 'text', text: store.name },
                                            { type: 'text', text: storeUrl },
                                        ]
                                    }
                                ]
                            }
                        },
                        summaryBody: `Sent abandoned cart reminder: ${cartConfig.templateName}`
                    });

                    order.abandonedReminderSent = true;
                    await order.save();
                    const abnPrefix = store.invoiceConfig?.prefixAbandoned || 'ABN-';
                    const abnNumber = order.orderNumber ? order.orderNumber.replace(/^(ORD|POS|ABN)-/i, abnPrefix) : order.orderNumber;
                    console.log(`[ABANDONED CART] Sent template to ${phone} for cart ${abnNumber}`);
                } catch (err) {
                    console.error(`[ABANDONED CART] Failed for ${phone}:`, err.response?.data || err.message);
                }
            }
        }
    } catch (cartErr) {
        console.error('Scheduler Abandoned Cart error:', cartErr);
    }

    // ── AUTO-TAG EXPIRY PRUNING ──────────────────────────────────────────
    // Remove tags from contacts where their TTL (expiresInHours) has lapsed
    await pruneExpiredTags();
}

// Initialize the scheduler
function initScheduler() {
    console.log('Campaign Scheduler initialized. Checking every 60 seconds...');

    // ── ACCOUNT DELETION (hourly): purge accounts whose 90-day grace period has ended ──
    every('accountDeletion', 'Account deletion', 60 * 60 * 1000, () =>
        require('../services/AccountDeletion').runDueDeletions()
            .catch(rethrow('[ACCOUNT DELETE] Job error:')));

    // ── VOICE CALLING (hourly): switch calling off at Meta when the add-on lapses or the
    //    messaging limit drops, and back on when the workspace qualifies again ──
    every('callReconcile', 'Voice calling reconcile', 60 * 60 * 1000, () =>
        require('../services/CallService').reconcileAllCalling()
            .catch(rethrow('[CALL] Reconcile job error:')));

    // ── DELIVERY LOG RETENTION (daily): drop logs of accounts deleted 180+ days ago ──
    every('deliveryLogPurge', 'Deleted-account log purge', 24 * 60 * 60 * 1000, () =>
        require('../services/AccountDeletion').purgeExpiredLogs()
            .catch(rethrow('[ACCOUNT DELETE] Log purge job error:')));

    // ── ACCOUNTING RECORDS (daily): 8 years after deletion, kept payments/invoices lose the person's details ──
    every('accountAnonymise', 'Accounting records anonymise', 24 * 60 * 60 * 1000, () =>
        require('../services/AccountDeletion').anonymiseExpiredAccounts()
            .catch(rethrow('[ACCOUNT ANON] Job error:')));

    // ── LOG RETENTION (#28, daily): trim operational/usage logs older than the retention window
    //    (default 180 days) for all accounts. Runs ~1 min after boot, then every 24h. Never throws.
    {
        const { pruneOldLogs } = require('../services/logRetention');
        setTimeout(() => {
            pruneOldLogs().catch((err) => console.error('[LOG-RETENTION] Startup prune error:', err.message));
        }, 60 * 1000);
        every('logRetention', 'Log retention', 24 * 60 * 60 * 1000, () =>
            pruneOldLogs().catch(rethrow('[LOG-RETENTION] Prune error:')));
    }

    // ── WEBHOOK INBOX (#10): reprocess webhook events left PENDING (crash recovery) + retries.
    //    Run once now to recover anything the previous process dropped mid-handling, then every 60s.
    //    Reprocessing is idempotent (inbound handling dedups by messageId), and old rows self-prune.
    {
        const { processPendingEvents } = require('../services/webhookInbox');
        processPendingEvents().catch((err) => console.error('[WEBHOOK-INBOX] Startup sweep error:', err.message));
        every('webhookSweep', 'Webhook inbox sweep', 60 * 1000, () =>
            processPendingEvents().catch(rethrow('[WEBHOOK-INBOX] Sweep error:')));
    }

    // ── STALE CAMPAIGN RECOVERY (Run once on startup) ──
    // If the server crashed mid-campaign, the campaign is stuck in SENDING state.
    // Since we just booted, we know no campaigns are actually running in memory.
    // We can safely resume all SENDING campaigns.
    (async () => {
        try {
            const staleMessages = await Message.findAll({
                where: { status: 'SENDING' }
            });
            if (staleMessages.length > 0) {
                console.log(`[RECOVERY] Found ${staleMessages.length} stale SENDING campaigns. Resuming...`);
                for (const msg of staleMessages) {
                    console.log(`[RECOVERY] Resuming campaign ${msg.id}...`);
                    // We pass a flag to tell the processor this is a recovery run
                    processCampaign(msg.id, true).catch(err => console.error(`[RECOVERY] Error [${msg.id}]:`, err));
                }
            }
        } catch (err) {
            console.error('[RECOVERY] Stale campaign check failed:', err);
        }
    })();

    every('scheduledCampaigns', 'Scheduled campaigns & add-on expiry', 60 * 1000, async () => {
        try {
            // Find messages that are SCHEDULED and due for sending (scheduledFor <= now)
            const dueMessages = await Message.findAll({
                where: {
                    status: 'SCHEDULED',
                    scheduledFor: {
                        [Op.lte]: new Date()
                    }
                },
                attributes: ['id', 'scheduledFor']
            });

            if (dueMessages.length > 0) {
                console.log(`Found ${dueMessages.length} due campaigns.`);

                // Process each due campaign.
                // #9: Claim each one ATOMICALLY (SCHEDULED -> SENDING) before dispatching.
                // The conditional UPDATE only succeeds for whichever tick/process gets there
                // first, so an overlapping tick or a restart can never pick up the same
                // campaign twice and send it twice. If the claim affects 0 rows, someone
                // else already took it — skip.
                for (const msg of dueMessages) {
                    try {
                        const [claimed] = await Message.update(
                            { status: 'SENDING' },
                            { where: { id: msg.id, status: 'SCHEDULED' } }
                        );
                        if (claimed === 1) {
                            console.log(`Claimed scheduled campaign: ${msg.id} (Due: ${msg.scheduledFor})`);
                            processCampaign(msg.id).catch(err => console.error(`Scheduler Error [${msg.id}]:`, err));
                        } else {
                            console.log(`Scheduled campaign ${msg.id} already claimed by another worker — skipping.`);
                        }
                    } catch (claimErr) {
                        console.error(`Scheduler claim error [${msg.id}]:`, claimErr);
                    }
                }
            }

            // Add-ons: remind 3 days before the end, expire ended periods (with a notice to the owner)
            try {
                const { processAddonExpiry } = require('../services/addonOrders');
                const { reminded, expired } = await processAddonExpiry();
                if (reminded || expired) console.log(`[ADDON-EXPIRY] ${reminded} reminder(s), ${expired} expired.`);
            } catch (addonErr) {
                console.error("Scheduler Error Expiring Addons:", addonErr);
            }
        } catch (err) {
            console.error('Scheduler main loop error:', err);
            throw err;
        }
    }); // Check every 60 seconds

    // ==========================================
    // Add-on payment recovery (every 10 mins): orders that were paid at the gateway but never reached
    // verify (tab closed, network drop, other device) are checked with the gateway and switched on.
    // ==========================================
    every('addonRecovery', 'Add-on payment recovery', 10 * 60 * 1000, async () => {
        try {
            const { reconcilePendingAddonOrders } = require('../services/addonOrders');
            const { checked, completed } = await reconcilePendingAddonOrders();
            if (completed) console.log(`[ADDON-RECOVERY] ${completed} of ${checked} pending order(s) completed.`);
        } catch (err) {
            console.error('[ADDON-RECOVERY] Error:', err.message);
            throw err;
        }
    });

    // ==========================================
    // Check Expiries and Quotas (Runs every 10 mins)
    // ==========================================
    every('expiryQuota', 'Expiry & quota checks', 10 * 60 * 1000, async () => {
        try {
            console.log('Running Expiry & Quota checks...');
            const User = require('../models/User');
            const Plan = require('../models/Plan');
            const SystemConfig = require('../models/SystemConfig');
            const Settings = require('../models/Settings');
            const { sendSystemMessage } = require('./systemMessenger');
            const Contact = require('../models/Contact');

            const config = await SystemConfig.getCachedConfig();
            const linkedAdminId = config?.settings?.linkedAdminUserId;

            // ==========================================
            // 2.5 EXPIRE PLANS — runs unconditionally, does NOT need linkedAdminId
            // ==========================================
            try {
                const now_expire = new Date();
                const expiredUsers = await User.findAll({
                    attributes: ['id', 'email', 'phone', 'plan', 'planStatus'],
                    where: {
                        planExpiry: { [Op.lt]: now_expire },
                        planStatus: { [Op.in]: ['Active', 'Trial', 'Pending'] }
                    }
                });

                if (expiredUsers.length > 0) {
                    // One UPDATE for all of them (plan 7.1, Phase 3), still guarded by the same conditions so an
                    // account renewed since the read is left alone. Clears the sign-in cache (User bulk hook).
                    const [, flipped] = await User.update(
                        { planStatus: 'Expired' },
                        {
                            where: {
                                id: { [Op.in]: expiredUsers.map(u => u.id) },
                                planExpiry: { [Op.lt]: now_expire },
                                planStatus: { [Op.in]: ['Active', 'Trial', 'Pending'] }
                            },
                            returning: ['id']
                        }
                    );
                    const flippedIds = new Set((flipped || []).map(u => u.id));
                    for (const expUser of expiredUsers) {
                        if (!flippedIds.has(expUser.id)) continue;
                        const previousPlan = expUser.plan;
                        const isTrial = expUser.planStatus === 'Trial';
                        console.log(`[EXPIRY] Plan expired for user: ${expUser.email} (was ${previousPlan})`);

                        // CRM tag update — only if linked CRM admin is configured
                        if (linkedAdminId && expUser.phone) {
                            try {
                                const contact = await Contact.findOne({ where: { userId: linkedAdminId, phone: expUser.phone } });
                                if (contact) {
                                    let updatedTags = (contact.tags || []).filter(t => typeof t !== 'string' || !t.startsWith('Plan: '));
                                    updatedTags.push(isTrial ? 'Trial Expired' : `${previousPlan} - Expired`);
                                    contact.tags = updatedTags;
                                    await contact.save();
                                    console.log(`[EXPIRY] Updated CRM tags for: ${expUser.email}`);
                                }
                            } catch (crmErr) {
                                console.error(`[EXPIRY] CRM tag update failed for ${expUser.email}:`, crmErr.message);
                            }
                        }
                    }
                }
            } catch (expireErr) {
                console.error('[EXPIRY] Plan expiry job error:', expireErr);
            }

            // WA notification alerts only work when linkedAdminId is configured
            if (!linkedAdminId) return;

            const adminSettings = await Settings.findOne({ where: { userId: linkedAdminId } });
            const waTemplates = adminSettings?.notificationTemplates?.whatsapp || {};
            const expiryTpl = waTemplates.expiryAlert;
            const quotaTpl = waTemplates.quotaLimit;

            const inactiveLoginTpl = waTemplates.inactiveLoginReminder;
            if (!expiryTpl?.enabled && !quotaTpl?.enabled && !inactiveLoginTpl?.enabled) return;

            // Fetch active users with phone numbers: only the columns the alerts read and write
            // (was every column of every active user, every 10 minutes)
            const activeUsers = await User.findAll({
                attributes: ['id', 'name', 'phone', 'plan', 'planId', 'planStatus', 'planExpiry', 'lastExpiryAlertDay',
                    'lastQuotaAlerts', 'extraTopupMessages', 'extraTopupContacts', 'extraTopupTeamMembers',
                    'teamMemberTopupExpiry', 'aiTokenBalance'],
                where: { planStatus: 'Active', phone: { [Op.and]: [{ [Op.not]: null }, { [Op.ne]: '' }] } }
            });

            const now = new Date();
            const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
            const endOfMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0);

            // Usage for every account in one grouped query per table, not 9 queries per account (plan section 4)
            const usageByUser = quotaTpl?.enabled
                ? await require('./quotaUsage').quotaUsageFor(activeUsers.map((u) => u.id), { startOfMonth, endOfMonth })
                : new Map();
            // Plans looked up once per run (a handful of plans), not once per account
            const { resolvePlanForUser } = require('../services/accountPlan');
            const planByKey = new Map();
            const planFor = async (u) => {
                const key = `${u.planId || ''}|${u.plan || ''}`;
                if (!planByKey.has(key)) planByKey.set(key, await resolvePlanForUser(u));
                return planByKey.get(key);
            };

            for (const user of activeUsers) {
                const userPhone = user.phone.replace(/\D/g, '');
                if (!userPhone) continue;

                const planDetails = await planFor(user);
                const usage = usageByUser.get(String(user.id)) || {};
                let alertsUpdated = false;
                let userLastQuotaAlerts = user.lastQuotaAlerts || {};

                // ─── 1. SUBSCRIPTION EXPIRY ALERTS ───
                if (expiryTpl?.enabled && user.planExpiry && user.planId) {
                    const expiryDate = new Date(user.planExpiry);
                    const daysLeft = Math.ceil((expiryDate - now) / (1000 * 60 * 60 * 24));
                    
                    // The reminder triggers are dynamic and stored in the admin template settings
                    const reminderDaysArray = expiryTpl.reminderDays || [15, 7, 3];
                    
                    if (daysLeft >= 0 && reminderDaysArray.includes(daysLeft)) {
                        if (user.lastExpiryAlertDay !== daysLeft) {
                            const contextMap = {
                                '{name}': user.name || 'User',
                                '{plan_name}': user.plan || 'Plan',
                                '{expiry_date}': expiryDate.toLocaleDateString(),
                                '{renewal_link}': 'https://platform/upgrade', // Fallback
                                '{days_left}': daysLeft.toString()
                            };

                            let parameters = [];
                            if (expiryTpl.selectedVariables && expiryTpl.selectedVariables.length > 0) {
                                parameters = expiryTpl.selectedVariables.map(v => ({
                                    type: 'text',
                                    text: contextMap[v] || 'N/A'
                                }));
                            } else {
                                parameters = [
                                    { type: 'text', text: user.name || 'User' },
                                    { type: 'text', text: user.plan || 'Plan' },
                                    { type: 'text', text: expiryDate.toLocaleDateString() },
                                    { type: 'text', text: daysLeft.toString() }
                                ];
                            }

                            // Send Alert
                            // Available Variables: {name}, {plan_name}, {expiry_date}, {renewal_link}
                            await sendSystemMessage(userPhone, 'template', {
                                templateName: expiryTpl.templateName,
                                languageCode: expiryTpl.languageCode || 'en_US',
                                components: [{
                                    type: 'body',
                                    parameters: parameters
                                }]
                            }, { source: 'platform_billing' });
                            user.lastExpiryAlertDay = daysLeft;
                            alertsUpdated = true;
                            console.log(`[ALERTS] Sent expiry alert to ${userPhone} for ${daysLeft} days left.`);
                        }
                    } else if (daysLeft < 0 && user.lastExpiryAlertDay !== -1) {
                        // Reset when expired
                        user.lastExpiryAlertDay = -1;
                        alertsUpdated = true;
                    } else if (daysLeft > Math.max(...reminderDaysArray) && user.lastExpiryAlertDay !== null) {
                         // Reset if they renewed
                         user.lastExpiryAlertDay = null;
                         alertsUpdated = true;
                    }
                }

                // ─── 2. QUOTA LIMIT ALERTS ───
                if (quotaTpl?.enabled && planDetails) {
                    const checkThresholds = async (currentUsage, limit, typeName) => {
                        if (limit <= 0) return; // Unlimited or invalid limit
                        const percent = (currentUsage / limit) * 100;
                        let triggerPercent = null;
                        if (percent >= 100) triggerPercent = 100;
                        else if (percent >= 90) triggerPercent = 90;
                        else if (percent >= 80) triggerPercent = 80;

                        if (triggerPercent && userLastQuotaAlerts[typeName] !== triggerPercent) {
                            const contextMap = {
                                '{name}': user.name || 'User',
                                '{limit_type}': typeName,
                                '{current_usage}': currentUsage.toString(),
                                '{max_limit}': limit.toString(),
                                '{upgrade_link}': limit.toString()
                            };

                            let parameters = [];
                            if (quotaTpl.selectedVariables && quotaTpl.selectedVariables.length > 0) {
                                parameters = quotaTpl.selectedVariables.map(v => ({
                                    type: 'text',
                                    text: contextMap[v] || 'N/A'
                                }));
                            } else {
                                parameters = [
                                    { type: 'text', text: user.name || 'User' },
                                    { type: 'text', text: typeName },
                                    { type: 'text', text: currentUsage.toString() },
                                    { type: 'text', text: limit.toString() }
                                ];
                            }

                            // Send Quota Alert
                            // Variables: {name}, {limit_type}, {current_usage}, {upgrade_link}
                            await sendSystemMessage(userPhone, 'template', {
                                templateName: quotaTpl.templateName,
                                languageCode: quotaTpl.languageCode || 'en_US',
                                components: [{
                                    type: 'body',
                                    parameters: parameters
                                }]
                            }, { source: 'platform_billing' });
                            userLastQuotaAlerts[typeName] = triggerPercent;
                            alertsUpdated = true;
                            console.log(`[ALERTS] Sent quota alert to ${userPhone} for ${typeName} at ${triggerPercent}%.`);
                        } else if (percent < 80 && userLastQuotaAlerts[typeName]) {
                            // Reset if quota refreshed or upgraded
                            delete userLastQuotaAlerts[typeName];
                            alertsUpdated = true;
                        }
                    };

                    // Messages Quota
                    const messagesSent = usage.messages || 0;
                    const msgLimit = planDetails.messageLimit + (user.extraTopupMessages || 0);
                    await checkThresholds(messagesSent, msgLimit, 'Monthly Messages');

                    // Contacts Quota
                    const contactsCount = usage.contacts || 0;
                    const contactLimit = planDetails.contactLimit + (user.extraTopupContacts || 0);
                    await checkThresholds(contactsCount, contactLimit, 'Contacts');

                    // Templates Quota
                    const templateCount = usage.templates || 0;
                    await checkThresholds(templateCount, planDetails.templateLimit, 'Templates');

                    // Quick Replies Quota
                    const qrCount = usage.quickReplies || 0;
                    await checkThresholds(qrCount, planDetails.quickReplyLimit, 'Quick Replies');

                    // Tags/Labels Quota
                    const tagCount = usage.tags || 0;
                    await checkThresholds(tagCount, planDetails.tagLimit, 'Tags');

                    // Groups Quota
                    const groupCount = usage.groups || 0;
                    await checkThresholds(groupCount, planDetails.groupLimit, 'Groups');

                    // Team Members Quota — use combined limit (plan + valid topup seats)
                    const teamCount = usage.teamMembers || 0;
                    const teamTopupValid = user.teamMemberTopupExpiry && new Date(user.teamMemberTopupExpiry) > new Date();
                    const teamTopupSeats = teamTopupValid ? (user.extraTopupTeamMembers || 0) : 0;
                    const effectiveTeamLimit = planDetails.teamMemberLimit + teamTopupSeats;
                    await checkThresholds(teamCount, effectiveTeamLimit, 'Team Members');

                    // FlowBot Flows Quota
                    const flowCount = usage.flows || 0;
                    await checkThresholds(flowCount, planDetails.flowLimit, 'FlowBot Flows');

                    // Media Storage Quota (MB)
                    // Live sum of store and vCard files, not the old counter that only went up (plan bug 5.13)
                    const storageUsedBytes = usage.storageBytes || 0;
                    const storageUsedMB = parseFloat((storageUsedBytes / (1024 * 1024)).toFixed(2));
                    await checkThresholds(storageUsedMB, planDetails.storageLimitMb, 'Storage (MB)');

                    // ── AI Tokens Quota ──────────────────────────────────────────────────
                    // ONLY alert users whose plan explicitly grants AI tokens (aiTokensAllowance > 0).
                    // Trial users and Free plans have aiTokensAllowance = 0 and must NEVER receive
                    // token depletion messages, even if their aiTokenBalance > 0 (all new accounts
                    // get a 100-token DB default regardless of plan — that is NOT a plan entitlement).
                    const aiBalance = user.aiTokenBalance || 0;
                    const planAiAllowance = planDetails.aiTokensAllowance || 0;

                    if (planAiAllowance <= 0) {
                        // Plan has no AI token allowance — silently clear any stale alert
                        if (userLastQuotaAlerts['AITokens']) {
                            delete userLastQuotaAlerts['AITokens'];
                            alertsUpdated = true;
                        }
                    } else {
                        // Plan grants AI tokens — alert on low balance thresholds.
                        // Only fire if user has previously used/received AI tokens on this plan.
                        const hasEverHadPlanTokens = aiBalance > 0 || userLastQuotaAlerts['AITokens'];

                        if (hasEverHadPlanTokens) {
                            let aiTrigger = null;
                            if (aiBalance <= 0) aiTrigger = '0';
                            else if (aiBalance <= 50) aiTrigger = '50';
                            else if (aiBalance <= 200) aiTrigger = '200';

                            if (aiTrigger && userLastQuotaAlerts['AITokens'] !== aiTrigger) {
                                await sendSystemMessage(userPhone, 'template', {
                                    templateName: quotaTpl.templateName,
                                    languageCode: quotaTpl.languageCode || 'en_US',
                                    components: [{
                                        type: 'body',
                                        parameters: [
                                            { type: 'text', text: user.name || 'User' },
                                            { type: 'text', text: 'AI Tokens' },
                                            { type: 'text', text: aiBalance.toString() },
                                            { type: 'text', text: 'Depleted' }
                                        ]
                                    }]
                                }, { source: 'platform_billing' });
                                userLastQuotaAlerts['AITokens'] = aiTrigger;
                                alertsUpdated = true;
                                console.log(`[ALERTS] Sent AI token alert to ${userPhone} (balance: ${aiBalance}).`);
                            } else if (aiBalance > 200 && userLastQuotaAlerts['AITokens']) {
                                // Balance topped up — reset so alert can fire again on next depletion
                                delete userLastQuotaAlerts['AITokens'];
                                alertsUpdated = true;
                            }
                        }
                    }
                }

                if (alertsUpdated) {
                    user.lastQuotaAlerts = userLastQuotaAlerts;
                    user.changed('lastQuotaAlerts', true); // Force sequelize to realize JSON changed
                    await user.save();
                }
            }

            // (Plan expiry is now handled above, unconditionally before the linkedAdminId gate)


            // Abandoned-cart reminders and tag expiry run in their own job (storeCartAndTags below):
            // they used to sit here, behind the linked-admin and alert-template checks (plan bug 5.11).


            // ==========================================
            // 4. INACTIVE USER LOGIN REMINDERS
            // ==========================================
            try {
                if (inactiveLoginTpl?.enabled && inactiveLoginTpl?.templateName) {
                    const inactiveDays = Math.max(1, parseInt(inactiveLoginTpl.inactiveDays) || 14);
                    const cutoff = new Date(now.getTime() - inactiveDays * 24 * 60 * 60 * 1000);

                    const inactiveUsers = await User.findAll({
                        where: {
                            phone: { [Op.and]: [{ [Op.not]: null }, { [Op.ne]: '' }] },
                            parentUserId: null,
                            [Op.and]: [
                                {
                                    [Op.or]: [
                                        { lastLogin: { [Op.lt]: cutoff } },
                                        { lastLogin: null }
                                    ]
                                },
                                {
                                    [Op.or]: [
                                        { lastInactiveReminderSent: null },
                                        { lastInactiveReminderSent: { [Op.lt]: cutoff } }
                                    ]
                                }
                            ]
                        }
                    });

                    for (const inactiveUser of inactiveUsers) {
                        const userPhone = inactiveUser.phone.replace(/\D/g, '');
                        if (!userPhone) continue;

                        const lastLoginDate = inactiveUser.lastLogin
                            ? new Date(inactiveUser.lastLogin).toLocaleDateString()
                            : 'Never';
                        const loginLink = process.env.FRONTEND_URL || 'https://app.onedash.cloud';

                        const contextMap = {
                            '{name}': inactiveUser.name || 'User',
                            '{days}': inactiveDays.toString(),
                            '{last_login_date}': lastLoginDate,
                            '{login_link}': loginLink
                        };

                        let parameters = [];
                        if (inactiveLoginTpl.selectedVariables && inactiveLoginTpl.selectedVariables.length > 0) {
                            parameters = inactiveLoginTpl.selectedVariables.map(v => ({
                                type: 'text',
                                text: contextMap[v] || 'N/A'
                            }));
                        } else {
                            parameters = [
                                { type: 'text', text: inactiveUser.name || 'User' },
                                { type: 'text', text: inactiveDays.toString() },
                                { type: 'text', text: lastLoginDate },
                                { type: 'text', text: loginLink }
                            ];
                        }

                        await sendSystemMessage(userPhone, 'template', {
                            templateName: inactiveLoginTpl.templateName,
                            languageCode: inactiveLoginTpl.languageCode || 'en_US',
                            components: [{ type: 'body', parameters }]
                        }, { source: 'platform_billing' });

                        inactiveUser.lastInactiveReminderSent = now;
                        await inactiveUser.save();
                        console.log(`[INACTIVE REMINDER] Sent to ${userPhone} (last login: ${lastLoginDate})`);
                    }
                }
            } catch (inactiveErr) {
                console.error('[INACTIVE REMINDER] Job error:', inactiveErr);
            }

        } catch (err) {
            console.error('Scheduler Expiry & Quota check error:', err);
            throw err;
        }
    }); // Check every 10 mins

    // ── STORE CART REMINDERS + TAG EXPIRY (every 10 mins, all accounts; plan bug 5.11) ──
    every('storeCartAndTags', 'Cart reminders & tag expiry', 10 * 60 * 1000, runCartRemindersAndTagExpiry);

    // ==========================================
    // 🚨 TRIAL EXPIRY ADMIN NOTIFICATIONS (Runs every 12 hours)
    // Fires a WA admin alert for users whose trial expires in 1 or 3 days
    // ==========================================
    every('trialAlerts', 'Trial expiry alerts', 12 * 60 * 60 * 1000, async () => {
        try {
            const { sendAdminAlert } = require('./systemMessenger');
            const User = require('../models/User');
            const { Op } = require('sequelize');
            const now = new Date();

            // Check for trials expiring in exactly 3 days and 1 day (with a 13-hour window to match 12h cron)
            const checkWindows = [
                { days: 3, label: '3' },
                { days: 1, label: '1' }
            ];

            for (const window of checkWindows) {
                const windowStart = new Date(now.getTime() + (window.days * 24 * 60 * 60 * 1000) - (13 * 60 * 60 * 1000));
                const windowEnd   = new Date(now.getTime() + (window.days * 24 * 60 * 60 * 1000));

                const expiringUsers = await User.findAll({
                    where: {
                        planStatus: 'Trial',
                        planExpiry: { [Op.between]: [windowStart, windowEnd] },
                        planId: { [Op.ne]: null }
                    },
                    attributes: ['id', 'name', 'email', 'planExpiry']
                });

                for (const user of expiringUsers) {
                    try {
                        await sendAdminAlert('trial_expiring', `Trial expiring in ${window.label} day(s) for ${user.name}`, {
                            name: user.name,
                            days: window.label
                        });
                        console.log(`[TRIAL EXPIRY] WA alert sent for ${user.email} (expires in ${window.label} day(s))`);
                    } catch (alertErr) {
                        console.error(`[TRIAL EXPIRY] WA alert failed for ${user.email}:`, alertErr.message);
                    }
                }
            }
        } catch (err) {
            console.error('[TRIAL EXPIRY] Scheduler error:', err.message);
            throw err;
        }
    }); // Check every 12 hours

    // ==========================================
    // 🔄 131049 RETRY PROCESSOR (Runs every 30 minutes)
    // Finds campaign messages (outbound ledger) with status=retry_pending whose retryAfter
    // timestamp has elapsed and re-fires them to Meta API.
    // Progressive schedule: 8h → 16h → 24h (3 retries max, 48h total window)
    // ==========================================
    every('retry131049', '131049 retry processor', 30 * 60 * 1000, async () => {
        try {
            await processRetries();
        } catch (err) {
            console.error('[SCHEDULER] Retry processor error:', err.message);
            throw err;
        }
    }); // Every 30 minutes

    // ==========================================
    // 📊 WHATSAPP USAGE SNAPSHOT (Runs every 6 hours)
    // Copies the last 3 days of Meta pricing_analytics for every workspace that
    // sent messages this week, so billing history is stored before Meta's 1-year window expires.
    // ==========================================
    every('usageSnapshot', 'WhatsApp usage snapshot', 6 * 60 * 60 * 1000, async () => {
        try {
            const OutboundMessage = require('../models/OutboundMessage');
            const { syncRange, ymd } = require('./waUsage');
            const rows = await OutboundMessage.findAll({
                where: { createdAt: { [Op.gte]: new Date(Date.now() - 7 * 86400000) } },
                attributes: [['ownerId', 'userId']], group: ['ownerId'], raw: true
            });
            const to = ymd(new Date());
            const from = ymd(new Date(Date.now() - 2 * 86400000));
            for (const { userId } of rows) {
                await syncRange(userId, from, to).catch(err => console.error('[USAGE-SYNC]', userId, err.message));
                await new Promise(r => setTimeout(r, 500));
            }
        } catch (err) {
            console.error('[SCHEDULER] Usage snapshot error:', err.message);
            throw err;
        }
    });

    // ==========================================
    // OUTBOUND LEDGER: one-time backfill + daily reconciliation
    // Backfill copies past messages into the ledger the first time the server starts with it.
    // Every day: rebuild plan counters from the ledger (self-healing), then compare Meta's
    // delivered count with ours per account and log any gap for the superadmin.
    // ==========================================
    (async () => {
        try { await require('../services/outbound/backfill').runIfEmpty(); }
        catch (err) { console.error('[OUTBOUND] Backfill failed:', err.message); }
    })();
    const reconcile = require('../services/outbound/reconcile');
    setTimeout(() => reconcile.run().catch(err => console.error('[OUTBOUND] Reconcile error:', err.message)), 10 * 60 * 1000);
    every('outboundReconcile', 'Outbound ledger reconcile', 24 * 60 * 60 * 1000, () =>
        reconcile.run().catch(rethrow('[OUTBOUND] Reconcile error:')));
}

module.exports = { initScheduler, runCartRemindersAndTagExpiry };
