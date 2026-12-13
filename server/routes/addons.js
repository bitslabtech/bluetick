const express = require('express');
const router = express.Router();
const AddonModel = require('../models/Addon');
const UserAddonModel = require('../models/UserAddon');
const { findOrCreateRow } = require('../utils/findOrCreateRow');
const User = require('../models/User');
const Settings = require('../models/Settings');
const auth = require('../middleware/auth');
const logActivity = require('../utils/logger');

const PaymentService = require('../services/PaymentService');
const Transaction = require('../models/Transaction');
const { sendAdminAlert } = require('../services/systemMessenger');

// Protect all addon routes
router.use(auth);

const { getAddonAccess, hasAddon, canBuy, grantPeriod, RENEW_WINDOW_DAYS } = require('../utils/addonAccess');
const { completeAddonOrder, itemRefFor } = require('../services/addonOrders');
const Plan = require('../models/Plan');

// Buying add-ons and changing their settings is for the account owner only. Team members act on the
// owner's workspace (auth sets req.user.id to the owner), so this checks who is actually signed in.
const ownerOnly = (req, res, next) => {
    if (req.user.parentUserId) {
        return res.status(403).json({ error: 'Only the account owner can buy add-ons or change their settings.', code: 'OWNER_ONLY' });
    }
    next();
};

const MAX_KB_CHARS = 50000;
const MAX_CONFIG_BYTES = 100 * 1024;

const maskConfig = (config) => {
    const safe = { ...(config || {}) };
    if (safe.apiKey) {
        const val = String(safe.apiKey);
        safe.apiKey = val.length > 4 ? '••••••••' + val.slice(-4) : '••••••••';
    }
    return safe;
};

// GET add-ons to show in the marketplace: everything for sale, plus hidden ones this account
// bought before or gets from its plan (so owners can still open, configure and renew them). `forSale` = on sale to new buyers.
router.get('/', async (req, res) => {
    try {
        const owned = await UserAddonModel.findAll({
            where: { userId: req.user.id, status: ['active', 'expired'] },
            attributes: ['addonId']
        });
        // ...and hidden ones the account's live plan includes
        let planKeys = [];
        const user = await User.findByPk(req.user.id, { attributes: ['plan', 'planStatus', 'planExpiry'] });
        if (user && ['Active', 'Trial'].includes(user.planStatus) && (!user.planExpiry || new Date(user.planExpiry) > new Date())) {
            const { resolvePlanForUser } = require('../services/accountPlan');
            const plan = await resolvePlanForUser(user);
            planKeys = Array.isArray(plan?.includedAddons) ? plan.includedAddons : [];
        }
        const { Op } = require('sequelize');
        const addons = await AddonModel.findAll({
            where: { [Op.or]: [{ isActive: true }, { id: owned.map(o => o.addonId) }, { module_key: planKeys }] },
            order: [['createdAt', 'DESC']]
        });
        res.json(addons.map(a => ({ ...a.toJSON(), forSale: !!a.isActive })));
    } catch (err) {
        console.error("GET Active Addons Error:", err);
        res.status(500).json({ error: 'Server Error' });
    }
});

// GET the account's add-ons: bought ones (active or expired) and the ones its current plan includes.
// Each entry: { addonId, status, source: 'purchase'|'plan', currentPeriodEnd, renewFrom, Addon }.
router.get('/my', async (req, res) => {
    try {
        const ownerId = req.user.id;
        // Not the per-account config (AI knowledge base, up to 100 KB): the list never returns it
        const rows = await UserAddonModel.findAll({ where: { userId: ownerId }, attributes: { exclude: ['config'] }, include: [{ model: AddonModel }] });
        const now = new Date();
        const out = [];
        const liveIds = new Set();
        for (const row of rows) {
            if (!row.Addon || row.status === 'included') continue;
            const end = row.currentPeriodEnd ? new Date(row.currentPeriodEnd) : null;
            const live = row.status === 'active' && (!end || end > now);
            if (live) liveIds.add(row.addonId);
            out.push({
                ...row.toJSON(),
                config: undefined,
                status: live ? 'active' : 'expired',
                source: 'purchase',
                renewFrom: end ? new Date(end.getTime() - RENEW_WINDOW_DAYS * 86400000) : null
            });
        }

        // Plan-included add-ons (only while the plan itself is live)
        const user = await User.findByPk(ownerId, { attributes: ['plan', 'planStatus', 'planExpiry'] });
        const planLive = user && ['Active', 'Trial'].includes(user.planStatus) && (!user.planExpiry || new Date(user.planExpiry) > now);
        if (planLive) {
            const { resolvePlanForUser } = require('../services/accountPlan');
            const plan = await resolvePlanForUser(user);
            const keys = Array.isArray(plan?.includedAddons) ? plan.includedAddons : [];
            if (keys.length) {
                const included = await AddonModel.findAll({ where: { module_key: keys } });
                for (const addon of included) {
                    if (liveIds.has(addon.id)) continue; // a live purchase already shows it
                    const i = out.findIndex(e => e.addonId === addon.id);
                    const entry = {
                        addonId: addon.id, userId: ownerId, status: 'active', source: 'plan',
                        currentPeriodEnd: user.planExpiry || null, renewFrom: null, Addon: addon.toJSON()
                    };
                    if (i >= 0) out[i] = entry; else out.push(entry);
                }
            }
        }
        res.json(out);
    } catch (err) {
        console.error("GET User Addons Error:", err);
        res.status(500).json({ error: 'Server Error' });
    }
});

// GET user's config for a specific addon
router.get('/my/:module_key/config', async (req, res) => {
    try {
        const access = await getAddonAccess(req.user.id, req.params.module_key);
        if (!access.addon) return res.status(404).json({ error: 'Add-on not found' });
        if (!access.active) {
            return res.status(403).json({ error: 'Not authorized', code: 'ADDON_EXPIRED', expiredAt: access.endsAt || null });
        }
        res.json({
            ...maskConfig(access.userAddon?.config),
            currentPeriodEnd: access.endsAt || null,
            source: access.source
        });
    } catch (err) {
        console.error("GET Addon Config Error:", err);
        res.status(500).json({ error: 'Server Error' });
    }
});

// PUT Save user's config for a specific addon
router.put('/my/:module_key/config', ownerOnly, async (req, res) => {
    try {
        const access = await getAddonAccess(req.user.id, req.params.module_key);
        if (!access.addon) return res.status(404).json({ error: 'Add-on not found' });
        if (!access.active) {
            return res.status(403).json({ error: 'Your add-on subscription has expired. Please renew to continue.', code: 'ADDON_EXPIRED' });
        }

        const configData = { ...(req.body || {}) };
        delete configData.currentPeriodEnd;
        delete configData.source;
        if (typeof configData.knowledgeBase === 'string' && configData.knowledgeBase.length > MAX_KB_CHARS) {
            return res.status(400).json({ error: `The knowledge base can be at most ${MAX_KB_CHARS.toLocaleString()} characters.` });
        }
        // Preserve existing apiKey if client sent back a masked value
        if (configData.apiKey && typeof configData.apiKey === 'string' && configData.apiKey.startsWith('••••••••')) {
            configData.apiKey = access.userAddon?.config?.apiKey || '';
        }

        const merged = { ...(access.userAddon?.config || {}), ...configData };
        if (Buffer.byteLength(JSON.stringify(merged)) > MAX_CONFIG_BYTES) {
            return res.status(400).json({ error: 'These settings are too large to save.' });
        }

        let userAddon = access.userAddon;
        if (userAddon) {
            userAddon.config = merged;
            await userAddon.save();
        } else {
            // Plan-included add-on with no row yet: store settings only ('included' never grants access)
            let created;
            [userAddon, created] = await findOrCreateRow(UserAddonModel, {
                where: { userId: req.user.id, addonId: access.addon.id },
                defaults: { userId: req.user.id, addonId: access.addon.id, status: 'included', config: merged }
            });
            if (!created) { // saved by a simultaneous request: keep its status, store these settings
                userAddon.config = merged;
                await userAddon.save();
            }
        }
        res.json({ message: 'Configuration saved successfully', config: maskConfig(userAddon.config) });
    } catch (err) {
        console.error("Save Addon Config Error:", err);
        res.status(500).json({ error: 'Server Error' });
    }
});

// Where the gateway sends the customer back: the app origin that made the request (already checked by
// CORS, so custom white-label domains work), never a URL taken from the request body.
const returnUrlFor = (req, addon) => {
    const origin = req.get('origin') || process.env.FRONTEND_URL || 'http://localhost:5173';
    return `${origin}/marketplace/${encodeURIComponent(addon.slug || addon.id)}`;
};

// POST Create Order for Addon (new purchase or renewal)
router.post('/:id/create-order', ownerOnly, async (req, res) => {
    try {
        const addon = await AddonModel.findByPk(req.params.id);
        if (!addon) return res.status(404).json({ error: 'Add-on not found or unavailable' });

        const access = await getAddonAccess(req.user.id, addon);
        const allowed = canBuy(access);
        if (!allowed.ok) {
            return res.status(allowed.status).json({ error: allowed.error, code: allowed.code, renewFrom: allowed.renewFrom });
        }

        const SystemConfig = require('../models/SystemConfig');
        const sysConfig = await SystemConfig.getCachedConfig();
        const isGodMode = sysConfig?.settings?.linkedAdminUserId === req.user.id || req.user.plan === 'System CRM';

        // FREE add-on, or the System CRM account: activate instantly, no payment
        if (!addon.price || parseFloat(addon.price) === 0 || isGodMode) {
            await grantPeriod(req.user.id, addon);
            await logActivity(req, 'Addon Activated', `User activated free add-on: ${addon.name}`);
            try {
                const user = await User.findByPk(req.user.id);
                await sendAdminAlert('addon_installed', `${user?.name || req.user.email} installed ${addon.name}`, {
                    name: user?.name || req.user.email,
                    addonName: addon.name
                });
            } catch (waErr) { console.error('[WA ALERT] addon_installed failed:', waErr.message); }
            return res.json({ instant: true, message: 'Free add-on activated instantly.' });
        }

        // PAID add-on -> order via PaymentService; the price and currency come from the database only
        const finalPriceToCharge = parseFloat(addon.price);
        const currency = addon.currency || 'INR';
        const returnUrl = returnUrlFor(req, addon);

        const paymentIntent = await PaymentService.createPaymentIntent({
            amount: finalPriceToCharge,
            currency,
            description: `Add-on: ${addon.name}`,
            orderNotes: { userId: req.user.id, addonId: addon.id },
            userEmail: req.user.email,
            userName: req.user.name,
            userPhone: req.user.phone || '', // PaymentService will DB-lookup if empty
            successUrl: returnUrl,
            cancelUrl: returnUrl
        });

        // Record the order so verify (or the recovery job) can bind the payment to THIS add-on and THIS
        // account, once. Logged as FAILED until paid (same pattern as plan checkout).
        const gatewayRef = PaymentService.getIntentReference(paymentIntent);
        if (!gatewayRef) {
            console.error('[ADDON] create-order: gateway returned no order reference', paymentIntent?.gateway);
            return res.status(502).json({ error: 'Could not start the payment. Please try again.' });
        }
        await Transaction.create({
            userId: req.user.id,
            amount: finalPriceToCharge,
            currency,
            planName: `Addon: ${addon.name}`,
            itemRef: itemRefFor(addon),
            status: 'FAILED',
            paymentGateway: paymentIntent.gateway,
            transactionReference: gatewayRef,
            userName: req.user.name || null,
            userEmail: req.user.email || null,
            userPhone: req.user.phone || null
        });

        res.json({ ...paymentIntent, addonName: addon.name, instant: false });
    } catch (err) {
        console.error("Create Addon Order Error:", err);
        res.status(500).json({ error: err.message || 'Server Error' });
    }
});

// POST Verify Payment and Activate Addon
router.post('/:id/verify-payment', ownerOnly, async (req, res) => {
    try {
        const { gateway, payload } = req.body;
        if (!gateway || !payload) {
            return res.status(400).json({ error: 'Missing payment verification fields.' });
        }

        const addon = await AddonModel.findByPk(req.params.id);
        if (!addon) return res.status(404).json({ error: 'Addon not found' });

        // ── SECURITY: bind the payment to the order create-order recorded ──────
        const transactionRef = PaymentService.getPayloadReference(gateway, payload);
        if (!transactionRef) return res.status(400).json({ error: 'Missing payment reference.' });

        const orderRecord = await Transaction.findOne({ where: { transactionReference: transactionRef } });
        if (!orderRecord) {
            console.warn(`[SECURITY] addon verify rejected — reference '${transactionRef}' not found. User: ${req.user.id}`);
            return res.status(400).json({ error: 'Payment order not recognized. Please contact support.' });
        }
        if (orderRecord.userId !== req.user.id) {
            console.warn(`[SECURITY] addon verify rejected — owner mismatch. Owner: ${orderRecord.userId}, Requester: ${req.user.id}`);
            return res.status(403).json({ error: 'Payment order does not belong to this account.' });
        }
        // Match on the add-on's id (renaming an add-on mid-checkout no longer breaks this).
        // Orders created before itemRef existed are matched by name, once, and get their itemRef filled in.
        const sameItem = orderRecord.itemRef
            ? orderRecord.itemRef === itemRefFor(addon)
            : orderRecord.planName === `Addon: ${addon.name}`;
        if (orderRecord.paymentGateway !== gateway || !sameItem) {
            console.warn(`[SECURITY] addon verify rejected — order is for '${orderRecord.itemRef || orderRecord.planName}' via ${orderRecord.paymentGateway}, request is '${addon.id}' via ${gateway}. User: ${req.user.id}`);
            return res.status(400).json({ error: 'This payment was not made for this add-on.' });
        }
        if (orderRecord.status === 'COMPLETED') {
            return res.status(409).json({ error: 'This payment has already been processed.' });
        }

        try {
            await PaymentService.verifyPayment({ gateway, payload });
        } catch (e) {
            return res.status(400).json({ error: e.message || 'Payment verification failed.' });
        }

        if (!orderRecord.itemRef) await orderRecord.update({ itemRef: itemRefFor(addon) });
        const result = await completeAddonOrder(orderRecord, { payload });
        if (result.already) {
            // The recovery job (or another tab) completed it first: the add-on is already on.
            return res.json({ success: true, message: 'Payment verified and add-on activated!' });
        }
        await logActivity(req, 'Addon Purchased', `User purchased add-on: ${addon.name} via ${gateway}`);
        res.json({ success: true, message: 'Payment verified and add-on activated!' });
    } catch (err) {
        console.error('Verify Addon Payment Error:', err);
        res.status(500).json({ error: err.message || 'Payment verification failed' });
    }
});

// ── Knowledge Base File Upload: Parse text/PDF and return extracted text ──
const multer = require('multer');
const fs = require('fs');
const path = require('path');
const kbUpload = multer({
    dest: 'uploads/kb_temp/',
    limits: { fileSize: 10 * 1024 * 1024 }, // 10MB max
    fileFilter: (req, file, cb) => {
        const allowed = ['text/plain', 'application/pdf', 'text/markdown', 'text/csv'];
        if (allowed.includes(file.mimetype) || file.originalname.endsWith('.txt') || file.originalname.endsWith('.pdf') || file.originalname.endsWith('.md') || file.originalname.endsWith('.csv')) {
            cb(null, true);
        } else {
            cb(new Error('Only .txt, .pdf, .md, and .csv files are supported.'));
        }
    }
});

const requireAiBot = async (req, res, next) => {
    try {
        if (await hasAddon(req.user.id, 'ai_bot')) return next();
        return res.status(403).json({ error: 'Add-on Required', code: 'ADDON_EXPIRED' });
    } catch (e) { return res.status(500).json({ error: 'Server Error' }); }
};

router.post('/my/ai_bot/parse-knowledge-file', ownerOnly, requireAiBot, kbUpload.single('file'), async (req, res) => {
    try {
        if (!req.file) {
            return res.status(400).json({ error: 'No file uploaded.' });
        }

        const filePath = req.file.path;
        const originalName = req.file.originalname;
        let extractedText = '';

        if (req.file.mimetype === 'application/pdf' || originalName.endsWith('.pdf')) {
            // Parse PDF
            const pdfParse = require('pdf-parse');
            const dataBuffer = fs.readFileSync(filePath);
            const pdfData = await pdfParse(dataBuffer);
            extractedText = pdfData.text || '';
        } else {
            // Plain text / markdown / csv
            extractedText = fs.readFileSync(filePath, 'utf-8');
        }

        // Cleanup temp file
        try { fs.unlinkSync(filePath); } catch (e) { /* ignore */ }

        if (!extractedText.trim()) {
            return res.status(400).json({ error: 'No text could be extracted from the file.' });
        }

        // Truncate if excessively long (keep under ~50k chars to avoid huge prompts)
        const maxLength = MAX_KB_CHARS;
        if (extractedText.length > maxLength) {
            extractedText = extractedText.substring(0, maxLength) + '\n\n... (content truncated — file exceeds 50,000 character limit)';
        }

        res.json({
            success: true,
            text: extractedText.trim(),
            fileName: originalName,
            charCount: extractedText.trim().length
        });
    } catch (err) {
        // Cleanup on error
        try { if (req.file?.path) fs.unlinkSync(req.file.path); } catch (e) { /* ignore */ }
        console.error('[KNOWLEDGE FILE] Parse error:', err);
        res.status(500).json({ error: err.message || 'Failed to parse file.' });
    }
});

module.exports = router;
