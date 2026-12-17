/**
 * Account deletion.
 *
 * purgeUser(user): permanently removes a user's operational data and uploaded files, and
 * soft-deletes the User row (name/email kept with the invoices for accounting). Runs when a
 * deletion's 90-day grace period ends, or at once for a superadmin "Delete now".
 *
 * Owner self-deletion: requestDeletion / cancelDeletion (the owner can still sign in and cancel).
 * Superadmin deletion: scheduleAdminDeletion (account locked, restorable) / restoreAdminDeletion /
 * deleteNow. runDueDeletions (scheduler) purges both kinds once the grace period ends.
 * Kept records: invoices and payments for INVOICE_RETENTION_YEARS (GST / Companies Act), delivery
 * logs for LOG_RETENTION_DAYS. anonymiseExpiredAccounts then removes the person's details.
 */
const crypto = require('crypto');
const { Op } = require('sequelize');
const { sequelize } = require('../config/database');
const User = require('../models/User');
const { deleteStores } = require('./StoreDeletion');

const GRACE_DAYS = 90;
const DAY_MS = 24 * 60 * 60 * 1000;
// Invoices and payment records are kept this long after deletion, then the person's details go.
const INVOICE_RETENTION_YEARS = 8;
// Delivery records are kept this long after deletion (IT Rules 2021 expect 180 days), then purged.
const LOG_RETENTION_DAYS = 180;

// Upload folders whose files are not tracked as MediaFile rows, but whose URLs sit in the
// user's own templates, flows and vCards.
const UNTRACKED_UPLOAD_URL = /https?:\/\/[^\s"'\\]+?\/(?:campaign-media|flows_media|vcard-hero)\/[^\s"'\\]+/g;

/** Every uploaded file of this user: [{ url, fileKey }]. Read before the rows are deleted. */
async function collectUserFiles(uid) {
    const files = new Map();
    const add = (url, fileKey = null) => { if (typeof url === 'string' && url.trim()) files.set(url.trim(), fileKey); };
    try {
        const MediaFile = require('../models/MediaFile');
        for (const f of await MediaFile.findAll({ where: { userId: uid }, attributes: ['url', 'fileKey'] })) add(f.url, f.fileKey);
    } catch (e) { /* model unavailable */ }
    try {
        const Settings = require('../models/Settings');
        const st = await Settings.findOne({ where: { userId: uid }, attributes: ['logoUrl', 'faviconUrl', 'registerBannerUrl'] });
        if (st) [st.logoUrl, st.faviconUrl, st.registerBannerUrl].forEach((u) => add(u));
    } catch (e) { /* model unavailable */ }
    for (const name of ['Template', 'Flow', 'Vcard']) {
        try {
            const Model = require(`../models/${name}`);
            for (const row of await Model.findAll({ where: { userId: uid } })) {
                const text = JSON.stringify(typeof row.toJSON === 'function' ? row.toJSON() : row);
                for (const m of text.match(UNTRACKED_UPLOAD_URL) || []) add(m);
            }
        } catch (e) { /* model unavailable */ }
    }
    return [...files].map(([url, fileKey]) => ({ url, fileKey }));
}

async function deleteFiles(files) {
    if (!files.length) return 0;
    const { deleteStorageFile } = require('../utils/storageProvider');
    for (const f of files) await deleteStorageFile(f.url, f.fileKey); // never throws
    return files.length;
}

async function purgeUser(user) {
    const uid = user.id;

    // Uploaded files (images, media, logos): their URLs are read from rows deleted below.
    try {
        const n = await deleteFiles(await collectUserFiles(uid));
        if (n) console.log(`[ACCOUNT DELETE] Deleted ${n} uploaded files of ${uid}`);
    } catch (e) {
        console.warn('[ACCOUNT DELETE] Uploaded file cleanup warning (non-fatal):', e.message);
    }

    // Voice calling: switch calling off at Meta while the WhatsApp credentials still exist, and drop
    // this workspace's call devices and history.
    try {
        const Settings = require('../models/Settings');
        const settings = await Settings.findOne({ where: { userId: uid } });
        const creds = settings?.callSettings?.enabled ? await require('./outbound/credentials').resolveSendSettings(uid) : null;
        if (creds?.metaAccessToken && creds?.metaPhoneNumberId) {
            await require('../utils/metaCalling').setCallingStatus(settings, false);
        }
    } catch (e) {
        console.warn('[ACCOUNT DELETE] Could not switch calling off at Meta (non-fatal):', e.message);
    }
    try { await require('../models/Call').destroy({ where: { userId: uid } }); } catch (e) { /* ignore */ }
    try { await require('../models/DeviceToken').destroy({ where: { userId: uid } }); } catch (e) { /* ignore */ }

    // Every step runs on its own: one that fails is logged with what it left behind, and the others still run.
    // (Before 13 Dec 2026 one shared try block hid a failing query, so contacts, flows and stores of deleted
    // accounts were left behind: plan bug 5.2.)
    const problems = [];
    const step = async (what, fn) => {
        try { await fn(); } catch (e) {
            problems.push(what);
            console.error(`[ACCOUNT DELETE] ${what} of ${uid} not deleted: ${e.message}`);
        }
    };

    // ── Step 1: Rows that hang off the account's rows, before their parents (foreign keys) ──
    // Stores with everything in them: orders, quotations, store customers, coupons, products, categories.
    await step('Stores', async () => {
        const stores = await sequelize.query('SELECT id FROM "WaStores" WHERE "userId" = :uid',
            { replacements: { uid }, type: sequelize.QueryTypes.SELECT });
        await deleteStores(stores.map((r) => r.id));
    });
    // Chat messages (they also cascade when the conversations go)
    await step('Chat messages', () => sequelize.query(
        'DELETE FROM "ChatMessages" WHERE "conversationId" IN (SELECT id FROM "Conversations" WHERE "userId" = :uid)', { replacements: { uid } }));
    // Chatbot positions: they block deleting both the contacts and the flows
    await step('Flow states', () => sequelize.query(
        `DELETE FROM "ContactFlowStates" WHERE "contactId" IN (SELECT id FROM "Contacts" WHERE "userId" = :uid)
            OR "flowId" IN (SELECT id FROM "Flows" WHERE "userId" = :uid)`, { replacements: { uid } }));

    // ── Step 1b: Delivery logs are kept, but without message content ───────
    // The recipients of a campaign are the outbound ledger rows. Keep them and the campaign rows ("Messages")
    // for LOG_RETENTION_DAYS (recipient number, status, times, Meta ids) and strip everything that holds
    // content or recipient lists. purgeExpiredLogs() removes the campaign rows for good afterwards.
    try {
        // Content on the outbound ledger rows of those campaigns (rendered card, pressed buttons)
        await sequelize.query(`UPDATE "OutboundMessages" SET "inboxPayload" = NULL, "clickedButton" = NULL, "clicks" = NULL WHERE "campaignId" IN (SELECT id FROM "Messages" WHERE "userId" = :uid)`, { replacements: { uid } });
        await sequelize.query(`UPDATE "Messages" SET "targetConfig" = '{}'::jsonb, "logs" = '[]'::jsonb, "referral" = NULL WHERE "userId" = :uid`, { replacements: { uid } });
    } catch (e) {
        console.warn('[ACCOUNT DELETE] Could not strip delivery log content (non-fatal):', e.message);
    }

    // ── Step 2: Delete direct-userId operational models ────────────────────
    // ⚠️  INTENTIONALLY EXCLUDED to preserve admin dashboard reports:
    //     Transaction, AiTokenLog, ActivityLog
    // Also kept: TechPartnerPayout rows (a partner's commission records, like payments; userId there is the
    // buyer). The account's own TechPartner profile is handled after this list (Step 2c).
    const OPERATIONAL_MODELS_WITH_USERID = [
        'VcardEnquiry', 'Vcard',
        'NfcOrder', 'NfcCard',
        'MetaAdCampaign',
        'FlowExecutionLog', 'Flow',
        'Form', // its responses and payment sessions cascade
        // 'Message' (campaign rows) is NOT deleted here: its ledger rows are kept, content-free,
        // for LOG_RETENTION_DAYS. See Step 1b and purgeExpiredLogs().
        'Conversation',
        'Contact',
        'ApiUsageLog', 'ApiKey', 'Webhook',
        'Group', 'Label', 'QuickReply', 'AutoTagRule',
        'Template',
        'MediaFile',
        'UserAddon',
    ];

    for (const modelName of OPERATIONAL_MODELS_WITH_USERID) {
        // force: true — permanent delete even for soft-delete models (e.g. Conversation)
        await step(modelName, () => require(`../models/${modelName}`).destroy({ where: { userId: uid }, force: true }));
    }

    // ── Step 2b: Models with non-standard FK field names ───────────────────
    try {
        const ReferralReward = require('../models/ReferralReward');
        await ReferralReward.destroy({ where: { [Op.or]: [{ referrerId: uid }, { referredUserId: uid }] } });
    } catch (e) { /* ignore */ }

    try {
        const TechPartnerEarning = require('../models/TechPartnerEarning');
        await TechPartnerEarning.destroy({ where: { [Op.or]: [{ referrerId: uid }, { referredUserId: uid }] } });
    } catch (e) { /* ignore */ }

    // ── Step 2c: The account's tech partner profile ────────────────────────
    // Payout records keep their partner (foreign key, migration 0019): a partner with payouts is switched off
    // instead of deleted, so its code stops working and the money records stay complete.
    await step('TechPartner', async () => {
        const TechPartner = require('../models/TechPartner');
        try {
            await TechPartner.destroy({ where: { userId: uid } });
        } catch (e) {
            if (e.name !== 'SequelizeForeignKeyConstraintError') throw e;
            await TechPartner.update({ enabled: false }, { where: { userId: uid } });
        }
    });

    // Delete Settings
    await step('Settings', () => require('../models/Settings').destroy({ where: { userId: uid } }));
    if (problems.length) {
        console.error(`[ACCOUNT DELETE] ${uid} finished with ${problems.length} part(s) not deleted: ${problems.join(', ')}. ` +
            'The account is still closed; delete the rest by hand.');
    }

    // ── Step 3: Soft-delete the User row ──────────────────────────────────
    // We KEEP name and email — admin JOINs for Top Token Consumers,
    // Activity Logs, and historical reports rely on these for identity.
    // We CLEAR only auth/security-sensitive fields.
    user.status = 'deleted';
    user.deletedAt = new Date();
    user.deletionScheduledFor = null;
    user.password = '$DELETED$' + crypto.randomBytes(32).toString('hex');
    user.metaAdsToken = null;
    user.inviteToken = null;
    user.referralCode = null;
    await user.save();
    // The WhatsApp connection goes with the account: the account row (token, WABA, number, status) and the Meta business
    try {
        await require('./whatsappAccounts').disconnect(user.id);
    } catch (e) { console.error('[AccountDeletion] Could not clear the WhatsApp connection of', user.id, '-', e.message); }
    try { require('../socket').disconnectUser(user.id); } catch (e) { /* live connections end on their own */ }
}

/** Soft-delete the workspace's team members (their data lives under the owner and is purged with it). */
async function purgeTeam(ownerId) {
    const members = await User.findAll({ where: { parentUserId: ownerId, status: { [Op.ne]: 'deleted' } } });
    for (const m of members) {
        try { await require('../models/DeviceToken').destroy({ where: { userId: m.id } }); } catch (e) { /* ignore */ }
        m.status = 'deleted';
        m.deletedAt = new Date();
        m.password = '$DELETED$' + crypto.randomBytes(32).toString('hex');
        m.inviteToken = null;
        m.referralCode = null;
        await m.save();
        try { require('../socket').disconnectUser(m.id); } catch (e) { /* ignore */ }
    }
    return members.length;
}

/** Owner asks to delete the whole workspace: scheduled GRACE_DAYS from now. */
async function requestDeletion(user) {
    const when = new Date(Date.now() + GRACE_DAYS * 24 * 60 * 60 * 1000);
    user.deletionScheduledFor = when;
    await user.save();
    return when;
}

async function cancelDeletion(user) {
    user.deletionScheduledFor = null;
    await user.save();
}

/** True while a superadmin deletion is waiting out its grace period (account locked, restorable). */
const isPendingAdminDeletion = (user) => !!(user && user.status === 'suspended' && user.deletionScheduledFor);

/**
 * Superadmin deletes a user: the account is locked at once (sign-in and every session refused)
 * and is wiped GRACE_DAYS from now unless restored. Live connections are closed.
 */
async function scheduleAdminDeletion(user) {
    user.status = 'suspended';
    user.deletionScheduledFor = new Date(Date.now() + GRACE_DAYS * DAY_MS);
    await user.save();
    try { require('../socket').disconnectUser(user.id); } catch (e) { /* ends on its own */ }
    if (!user.parentUserId) {
        // Team members work in this workspace: they are locked out while their owner is (see middleware/auth)
        try {
            const members = await User.findAll({ where: { parentUserId: user.id, status: { [Op.ne]: 'deleted' } }, attributes: ['id'] });
            for (const m of members) { try { require('../socket').disconnectUser(m.id); } catch (e) { /* ignore */ } }
        } catch (e) { /* ignore */ }
    }
    return user.deletionScheduledFor;
}

/** Undo a superadmin deletion during the grace period: nothing was deleted, sign-in works again. */
async function restoreAdminDeletion(user) {
    user.status = 'active';
    user.deletionScheduledFor = null;
    await user.save();
}

/** Wipe now (superadmin "Delete now"): an owner's team goes with the workspace. */
async function deleteNow(user) {
    const team = user.parentUserId ? 0 : await purgeTeam(user.id);
    await purgeUser(user);
    return team;
}

/** Scheduler: delete every account (owner deletion or superadmin deletion) whose grace period has ended. */
async function runDueDeletions(now = new Date()) {
    const due = await User.findAll({
        where: { deletionScheduledFor: { [Op.lte]: now }, status: { [Op.ne]: 'deleted' }, isAdmin: false },
    });
    // Owners first: their team goes with them.
    due.sort((a, b) => (a.parentUserId ? 1 : 0) - (b.parentUserId ? 1 : 0));
    let done = 0;
    for (const u of due) {
        if (u.status === 'deleted') continue; // went with its owner's workspace in this run
        try {
            const team = await deleteNow(u);
            done++;
            console.log(`[ACCOUNT DELETE] Deleted ${u.parentUserId ? 'team member' : 'workspace'} ${u.id}${team ? ` (${team} team members)` : ''} after the grace period`);
        } catch (e) {
            console.error(`[ACCOUNT DELETE] Failed for ${u.id}:`, e.message);
        }
    }
    return done;
}

/**
 * Scheduler: permanently delete the kept delivery logs (and their campaign rows) of accounts
 * deleted more than LOG_RETENTION_DAYS ago. Idempotent; once done it finds nothing.
 */
async function purgeExpiredLogs(now = new Date()) {
    const cutoff = new Date(now.getTime() - LOG_RETENTION_DAYS * 24 * 60 * 60 * 1000);
    const users = await User.findAll({ where: { status: 'deleted', deletedAt: { [Op.lte]: cutoff } }, attributes: ['id'] });
    for (const { id: uid } of users) {
        try {
            await sequelize.query(`DELETE FROM "Messages" WHERE "userId" = :uid`, { replacements: { uid } });
        } catch (e) {
            console.error(`[ACCOUNT DELETE] Log purge failed for ${uid}:`, e.message);
        }
    }
    return users.length;
}

/**
 * Scheduler: INVOICE_RETENTION_YEARS after an account was deleted, the records kept for accounting
 * lose the person's details: name, email, phone and billing details on the user, its payments and
 * invoices; invoice PDFs and payment screenshots are deleted; support tickets are deleted; the
 * email is blanked out of activity log text. Amounts, dates and numbers stay for the books.
 * Idempotent: an anonymised account's email is `deleted-<id>` at ANON_DOMAIN. An account whose
 * email was released for a new sign-up (`released-<id>`) is still anonymised when its time comes.
 */
const ANON_DOMAIN = '@deleted.invalid';
async function anonymiseExpiredAccounts(now = new Date()) {
    const cutoff = new Date(now);
    cutoff.setFullYear(cutoff.getFullYear() - INVOICE_RETENTION_YEARS);
    const users = await User.findAll({
        where: { status: 'deleted', deletedAt: { [Op.lte]: cutoff }, email: { [Op.notLike]: `deleted-%${ANON_DOMAIN}` } },
    });
    for (const user of users) {
        const uid = user.id;
        const oldEmail = user.email;
        try {
            const files = [];
            try {
                const Transaction = require('../models/Transaction');
                for (const t of await Transaction.findAll({ where: { userId: uid }, attributes: ['id', 'paymentScreenshotUrls'] })) {
                    (Array.isArray(t.paymentScreenshotUrls) ? t.paymentScreenshotUrls : []).forEach((url) => files.push({ url }));
                }
                await Transaction.update(
                    { userName: null, userEmail: null, userPhone: null, manualPaymentNote: null, paymentScreenshotUrls: [] },
                    { where: { userId: uid } },
                );
            } catch (e) { console.warn('[ACCOUNT ANON] Payments:', e.message); }
            try {
                const Invoice = require('../models/Invoice');
                for (const inv of await Invoice.findAll({ where: { userId: uid }, attributes: ['id', 'pdfUrl', 'pdfPath'] })) {
                    // pdfPath holds the PDF's full URL too (InvoiceService)
                    new Set([inv.pdfUrl, inv.pdfPath].filter(Boolean)).forEach((url) => files.push({ url }));
                }
                await Invoice.update(
                    { buyerName: 'Deleted customer', buyerEmail: null, buyerPhone: null, buyerCompany: null, buyerAddress: null, buyerGstin: null, buyerPan: null, buyerPincode: null, pdfUrl: null, pdfPath: null },
                    { where: { userId: uid } },
                );
            } catch (e) { console.warn('[ACCOUNT ANON] Invoices:', e.message); }
            try { await require('../models/Ticket').destroy({ where: { userId: uid } }); } catch (e) { /* ignore */ }
            await deleteFiles(files);
            if (oldEmail) {
                try {
                    await sequelize.query(`UPDATE "ActivityLogs" SET "details" = REPLACE("details", :email, '[deleted user]') WHERE "details" LIKE :like`,
                        { replacements: { email: oldEmail, like: `%${oldEmail}%` } });
                } catch (e) { console.warn('[ACCOUNT ANON] Activity logs:', e.message); }
            }
            user.name = 'Deleted user';
            user.email = `deleted-${uid}${ANON_DOMAIN}`;
            user.phone = null;
            user.company = null;
            user.billingProfile = null;
            await user.save();
        } catch (e) {
            console.error(`[ACCOUNT ANON] Failed for ${uid}:`, e.message);
        }
    }
    return users.length;
}

/**
 * A deleted person may sign up again with the same email or phone. Deleted accounts holding them
 * let go: the email becomes `released-<id>` at ANON_DOMAIN and the phone is cleared, so the new
 * account can take them. The old record's payments and invoices keep their own copy of the
 * buyer's details until anonymiseExpiredAccounts removes it; the email is blanked out of activity
 * log text now, because that job finds it through the account's email, which is about to change.
 * Only accounts with status 'deleted' are touched. Returns how many were released.
 */
async function releaseDeletedIdentity({ email, phones = [] } = {}) {
    const or = [];
    if (email) or.push({ email: String(email).trim().toLowerCase() }, { email: String(email).trim() });
    const ph = [...new Set(phones.filter(Boolean).map(String))];
    if (ph.length) or.push({ phone: ph });
    if (!or.length) return 0;
    const users = await User.findAll({ where: { status: 'deleted', [Op.or]: or } });
    for (const user of users) {
        const oldEmail = user.email;
        if (oldEmail && !oldEmail.endsWith(ANON_DOMAIN)) {
            try {
                await sequelize.query(`UPDATE "ActivityLogs" SET "details" = REPLACE("details", :email, '[deleted user]') WHERE "details" LIKE :like`,
                    { replacements: { email: oldEmail, like: `%${oldEmail}%` } });
            } catch (e) { console.warn('[ACCOUNT RELEASE] Activity logs:', e.message); }
            user.email = `released-${user.id}${ANON_DOMAIN}`;
        }
        user.phone = null;
        await user.save();
    }
    return users.length;
}

module.exports = {
    GRACE_DAYS, LOG_RETENTION_DAYS, INVOICE_RETENTION_YEARS, ANON_DOMAIN,
    purgeExpiredLogs, purgeUser, purgeTeam, requestDeletion, cancelDeletion, runDueDeletions,
    isPendingAdminDeletion, scheduleAdminDeletion, restoreAdminDeletion, deleteNow, anonymiseExpiredAccounts,
    collectUserFiles, releaseDeletedIdentity,
};
