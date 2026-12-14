const express = require('express');
const router = express.Router();
const { Op } = require('sequelize');
const { authLimiter } = require('../middleware/rateLimiter');
const loginLockout = require('../utils/loginLockout'); // #37 per-account brute-force lockout
const verifyTurnstile = require('../middleware/turnstile');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const Settings = require('../models/Settings');
const { findOrCreateRow } = require('../utils/findOrCreateRow');
const AdminNotification = require('../models/AdminNotification');
const SystemConfig = require('../models/SystemConfig');
const LandingPage = require('../models/LandingPage');
const otpStore = require('../utils/otpStore');

const logActivity = require('../utils/logger');
const { sendSystemMessage, sendAdminAlert } = require('../services/systemMessenger');
const { setAuthCookies, clearAuthCookies } = require('../utils/cookieHelper');
const { getPlatformOwner } = require('../utils/platformAccount');
const { capabilitiesFor } = require('../config/permissions');

// Generate Token Helper (#7)
// Access tokens are short-lived; the mobile app keeps a long-lived REFRESH token and
// swaps it for a new access token (silently) via /mobile-refresh. Account status and
// per-user session revocation are re-checked on every request by the auth middleware,
// so a suspend/delete or password change takes effect within one request regardless
// of a token's natural lifetime.
//
// MOBILE_ACCESS_TTL defaults to 365d for backward compatibility with already-installed
// app builds that do not yet use the refresh token. Set it to '30m' in the server
// environment once the mobile app ships refresh-token support — then a stolen/old access
// token is only usable for 30 minutes, while active users never have to sign in again.
const MOBILE_TOKEN_TTL = process.env.MOBILE_ACCESS_TTL || '365d';
const REFRESH_TOKEN_TTL = process.env.MOBILE_REFRESH_TTL || '60d';
const generateToken = (user, { mobile = false } = {}) => {
    const payload = {
        user: {
            id: user.id,
            name: user.name,
            email: user.email,
            isAdmin: user.isAdmin // Include isAdmin
        }
    };
    const expiresIn = user.isAdmin ? '2h' : (mobile ? MOBILE_TOKEN_TTL : '7d');
    return jwt.sign(payload, process.env.JWT_SECRET, { expiresIn, algorithm: 'HS256' });
};

// Long-lived refresh token — carries only the user id and a type marker, and is accepted
// ONLY by /mobile-refresh (never by the auth middleware) to mint fresh access tokens.
const generateRefreshToken = (user) => {
    return jwt.sign(
        { user: { id: user.id }, type: 'refresh' },
        process.env.JWT_SECRET,
        { expiresIn: REFRESH_TOKEN_TTL, algorithm: 'HS256' }
    );
};

/**
 * GET OTP Config from SystemConfig.
 * Returns the whatsappOtp settings block with safe defaults.
 */
const getOtpConfig = async () => {
    let cfg = {};
    const adminUser = await getPlatformOwner();
    if (adminUser) {
        const settings = await Settings.findOne({ where: { userId: adminUser.id } });
        cfg = settings?.securityConfig?.whatsappOtp || {};
    }
    return {
        enabled: cfg.enabled === true,
        otpExpirySec: cfg.otpExpirySec || 300,
        resendCooldownSec: cfg.resendCooldownSec || 60,
        maxResendPerHour: cfg.maxResendPerHour || 3,
        maxVerifyAttempts: cfg.maxVerifyAttempts || 5,
        // Template mode: when set, uses an approved Meta template to send OTP.
        // Required for reaching new users who haven't messaged the business number
        // in the last 24 hours (Meta enforces the session window for free-form text).
        // Leave empty to fall back to plain text (only works within 24h session).
        templateName: cfg.templateName || '',       // e.g. 'otp_verification'
        templateLanguage: cfg.templateLanguage || 'en',  // template language code
        // OTP variable position in template body — default {{1}}
        otpVariableIndex: cfg.otpVariableIndex || 1,
        // Plain text fallback message (used when templateName is empty)
        messageTemplate: cfg.messageTemplate ||
            'Your {{appName}} verification code is *{{otp}}*. Valid for {{minutes}} minutes. Do not share this code with anyone.'
    };
};

// ─────────────────────────────────────────────────────────────────────────────
// SEND OTP  —  POST /api/auth/send-otp
// Sends a WhatsApp OTP to the given phone number with full anti-abuse protection.
// Supports two modes:
//   1. Template mode (recommended) — uses an approved Meta WhatsApp template.
//      Required for new users who haven't messaged your number in the last 24h.
//   2. Text mode (fallback) — plain text message. Only works within a 24h
//      conversation window; Meta will reject it for cold outbound.
// ─────────────────────────────────────────────────────────────────────────────
router.post('/send-otp', authLimiter, async (req, res) => {
    try {
        const { phone } = req.body;

        if (!phone) {
            return res.status(400).json({ error: 'Phone number is required.' });
        }

        const otpConfig = await getOtpConfig();

        if (!otpConfig.enabled) {
            return res.status(400).json({ error: 'WhatsApp OTP verification is not enabled.' });
        }

        const normalized = otpStore.normalizePhone(phone);
        if (normalized.length < 7) {
            return res.status(400).json({ error: 'Invalid phone number.' });
        }

        // ── Pre-send Check: Prevent sending OTP if account already exists ──
        // Saves WhatsApp template message charges and informs user immediately.
        // A deleted account doesn't count: its number can be used to sign up again
        const existingUser = await User.findOne({
            where: {
                [Op.or]: [
                    { phone: phone },
                    { phone: normalized },
                    { phone: `+${normalized}` }
                ],
                status: { [Op.ne]: 'deleted' }
            }
        });
        if (existingUser) {
            return res.status(400).json({ error: 'An account with this phone number already exists. Please log in.' });
        }

        // ── Rate limit check ──
        const limitCheck = await otpStore.checkSendLimits(normalized, otpConfig);
        if (!limitCheck.allowed) {
            return res.status(429).json({
                error: limitCheck.reason,
                retryAfterSec: limitCheck.retryAfterSec,
                blocked: Boolean(limitCheck.blocked)
            });
        }

        // ── Generate OTP ──
        const otp = await otpStore.createOtp(normalized, otpConfig);

        const sysConfig = await SystemConfig.getCachedConfig();
        const appName = sysConfig?.settings?.appName || 'OneDash';
        const minutes = Math.ceil(otpConfig.otpExpirySec / 60);

        let result;

        if (otpConfig.templateName) {
            // ── TEMPLATE MODE (recommended for cold outbound) ──
            // Build component parameters: the OTP goes into the body variable position.
            // Standard authentication templates have one body variable: {{1}} = OTP code.
            const varIndex = (otpConfig.otpVariableIndex || 1) - 1; // 0-indexed
            const bodyParams = [];
            // Fill slots up to the OTP position with empty strings, then place the OTP
            for (let i = 0; i < varIndex; i++) bodyParams.push({ type: 'text', text: '' });
            bodyParams.push({ type: 'text', text: otp });

            let templatePayload = {
                templateName: otpConfig.templateName,
                languageCode: otpConfig.templateLanguage || 'en',
                components: [
                    {
                        type: 'body',
                        parameters: bodyParams
                    }
                ]
            };

            // By default, try WITHOUT the button component first. 
            // Meta API: "If you are using the copy code button, do not include a button component"
            result = await sendSystemMessage(phone, 'template', templatePayload, { source: 'platform_otp' });

            // If it fails with 131008 (Required parameter is missing), the template likely 
            // has an Autofill button or is a Utility template that REQUIRES the button component.
            if (!result.success && result.error?.error?.code === 131008) {
                console.log('[OTP] Retrying with URL button component...');
                templatePayload.components.push({
                    type: 'button',
                    sub_type: 'url',
                    index: '0',
                    parameters: [
                        { type: 'text', text: otp }
                    ]
                });
                result = await sendSystemMessage(phone, 'template', templatePayload, { source: 'platform_otp' });
            }
        } else {
            // ── TEXT MODE (fallback — only works within 24h conversation window) ──
            const messageBody = otpConfig.messageTemplate
                .replace('{{otp}}', otp)
                .replace('{{appName}}', appName)
                .replace('{{minutes}}', minutes);

            result = await sendSystemMessage(phone, 'text', { body: messageBody }, { source: 'platform_otp' });
        }

        if (!result.success) {
            // Don't expose internal error; give a friendly message
            console.error('[OTP] WhatsApp send failed:', result.error);
            return res.status(503).json({
                error: 'Failed to send verification code. Please ensure your WhatsApp number is correct and try again.'
            });
        }

        return res.json({
            success: true,
            expiresIn: otpConfig.otpExpirySec,
            cooldownSec: otpConfig.resendCooldownSec,
            message: `Verification code sent to ${phone.slice(0, -4).replace(/./g, '•')}${phone.slice(-4)}`
        });
    } catch (err) {
        console.error('[SEND OTP] Error:', err);
        res.status(500).json({ error: 'Server error. Please try again.' });
    }
});

// ─────────────────────────────────────────────────────────────────────────────
// VERIFY OTP  —  POST /api/auth/verify-otp
// Verifies the code and returns a short-lived phoneVerifiedToken (JWT, 10 min).
// This token must be submitted with the registration request.
// ─────────────────────────────────────────────────────────────────────────────
router.post('/verify-otp', authLimiter, async (req, res) => {
    try {
        const { phone, otp } = req.body;

        if (!phone || !otp) {
            return res.status(400).json({ error: 'Phone number and verification code are required.' });
        }

        const otpConfig = await getOtpConfig();
        if (!otpConfig.enabled) {
            return res.status(400).json({ error: 'WhatsApp OTP verification is not enabled.' });
        }

        const normalized = otpStore.normalizePhone(phone);
        const result = await otpStore.verifyOtp(normalized, otp, otpConfig);

        if (!result.valid) {
            return res.status(400).json({
                error: result.reason,
                blocked: Boolean(result.blocked),
                maxAttemptsReached: Boolean(result.maxAttemptsReached)
            });
        }

        // Issue a short-lived phoneVerifiedToken — proves the phone was verified.
        // Registration endpoint will check this token before creating the account.
        const phoneVerifiedToken = jwt.sign(
            { verifiedPhone: phone, normalized },
            process.env.JWT_SECRET,
            { expiresIn: '10m', algorithm: 'HS256' }
        );

        return res.json({
            success: true,
            phoneVerifiedToken,
            message: 'Phone number verified successfully.'
        });
    } catch (err) {
        console.error('[VERIFY OTP] Error:', err);
        res.status(500).json({ error: 'Server error. Please try again.' });
    }
});

// REGISTER
// ─────────────────────────────────────────────────────────────────────────────
// FORGOT PASSWORD SEND OTP  —  POST /api/auth/forgot-password-otp
// ─────────────────────────────────────────────────────────────────────────────
router.post('/forgot-password-otp', authLimiter, async (req, res) => {
    try {
        const { phone } = req.body;
        if (!phone) {
            return res.status(400).json({ error: 'Phone number is required.' });
        }

        const otpConfig = await getOtpConfig();
        if (!otpConfig.enabled) {
            return res.status(400).json({ error: 'WhatsApp OTP is not enabled.' });
        }

        const normalized = otpStore.normalizePhone(phone);
        if (normalized.length < 7) {
            return res.status(400).json({ error: 'Invalid phone number.' });
        }

        // Check if user exists before sending OTP for password reset
        let user = await User.findOne({ where: { phone: normalized } });
        if (!user) {
            // Also check raw phone if stored without normalization
            user = await User.findOne({ where: { phone } });
        }
        
        if (!user) {
            return res.status(404).json({ error: 'No account found with this phone number.' });
        }

        const limitCheck = await otpStore.checkSendLimits(normalized, otpConfig);
        if (!limitCheck.allowed) {
            return res.status(429).json({ error: limitCheck.reason, retryAfterSec: limitCheck.retryAfterSec });
        }

        const otp = await otpStore.createOtp(normalized, otpConfig);
        const sysConfig = await SystemConfig.getCachedConfig();
        const appName = sysConfig?.settings?.appName || 'OneDash';
        const minutes = Math.ceil(otpConfig.otpExpirySec / 60);

        let result;

        if (otpConfig.templateName) {
            const varIndex = (otpConfig.otpVariableIndex || 1) - 1;
            const bodyParams = [];
            for (let i = 0; i < varIndex; i++) bodyParams.push({ type: 'text', text: '' });
            bodyParams.push({ type: 'text', text: otp });

            let templatePayload = {
                templateName: otpConfig.templateName,
                languageCode: otpConfig.templateLanguage || 'en',
                components: [ { type: 'body', parameters: bodyParams } ]
            };

            result = await sendSystemMessage(phone, 'template', templatePayload, { source: 'platform_otp' });

            if (!result.success && result.error?.error?.code === 131008) {
                templatePayload.components.push({
                    type: 'button', sub_type: 'url', index: '0',
                    parameters: [ { type: 'text', text: otp } ]
                });
                result = await sendSystemMessage(phone, 'template', templatePayload, { source: 'platform_otp' });
            }
        } else {
            const messageBody = otpConfig.messageTemplate
                .replace('{{otp}}', otp)
                .replace('{{appName}}', appName)
                .replace('{{minutes}}', minutes);
            result = await sendSystemMessage(phone, 'text', { body: messageBody }, { source: 'platform_otp' });
        }

        if (!result.success) {
            console.error('[OTP] WhatsApp send failed:', result.error);
            return res.status(503).json({ error: 'Failed to send verification code.' });
        }

        return res.json({
            success: true,
            expiresIn: otpConfig.otpExpirySec,
            cooldownSec: otpConfig.resendCooldownSec,
            message: `Verification code sent to ${phone.slice(0, -4).replace(/./g, '•')}${phone.slice(-4)}`
        });
    } catch (err) {
        console.error('[FORGOT PWD OTP] Error:', err);
        res.status(500).json({ error: 'Server error. Please try again.' });
    }
});

// ─────────────────────────────────────────────────────────────────────────────
// RESET PASSWORD OTP  —  POST /api/auth/reset-password-otp
// ─────────────────────────────────────────────────────────────────────────────
router.post('/reset-password-otp', authLimiter, async (req, res) => {
    try {
        const { phone, otp, newPassword } = req.body;
        if (!phone || !otp || !newPassword) {
            return res.status(400).json({ error: 'Phone, OTP, and new password are required.' });
        }

        if (newPassword.length < 6) {
            return res.status(400).json({ error: 'Password must be at least 6 characters long.' });
        }

        const otpConfig = await getOtpConfig();
        if (!otpConfig.enabled) {
            return res.status(400).json({ error: 'WhatsApp OTP is not enabled.' });
        }

        const normalized = otpStore.normalizePhone(phone);
        const result = await otpStore.verifyOtp(normalized, otp, otpConfig);

        if (!result.valid) {
            return res.status(400).json({
                error: result.reason,
                blocked: Boolean(result.blocked),
                maxAttemptsReached: Boolean(result.maxAttemptsReached)
            });
        }

        let user = await User.findOne({ where: { phone: normalized } });
        if (!user) {
            user = await User.findOne({ where: { phone } });
        }

        if (!user) {
            return res.status(404).json({ error: 'No account found with this phone number.' });
        }

        const salt = await bcrypt.genSalt(10);
        user.password = await bcrypt.hash(newPassword, salt);
        // #7: A reset (account recovery) ends every existing session, so a token stolen
        // before the reset can no longer be used afterwards. The user logs in afresh.
        user.sessionsRevokedAt = new Date();
        await user.save();

        return res.json({ success: true, message: 'Password reset successfully. You can now login.' });
    } catch (err) {
        console.error('[RESET PWD OTP] Error:', err);
        res.status(500).json({ error: 'Server error. Please try again.' });
    }
});

// REGISTER
router.post('/register', authLimiter, verifyTurnstile, async (req, res) => {
    try {
        let { name, email, password, selectedPlan, startTrial, ref, partnerCode, phone } = req.body;
        if (email) email = email.trim().toLowerCase();

        // Fetch Global Security Settings from the primary admin
        const adminUser = await getPlatformOwner();
        let securityConfig = null;
        let notificationTemplates = null;
        let appName = 'OneDash';
        if (adminUser) {
            const adminSettings = await Settings.findOne({ where: { userId: adminUser.id } });
            if (adminSettings) {
                securityConfig = adminSettings.securityConfig;
                notificationTemplates = adminSettings.notificationTemplates;
                if (adminSettings.appName) appName = adminSettings.appName;
            }
        }

        // 1. Enforce Allow Registration Policy
        if (securityConfig && securityConfig.allowRegistration === false) {
            return res.status(403).json({ error: 'User registration is currently disabled by the administrator.' });
        }

        // 1b. Enforce WhatsApp OTP verification (if enabled)
        const otpConfig = await getOtpConfig();
        if (otpConfig.enabled) {
            const { phoneVerifiedToken } = req.body;
            if (!phoneVerifiedToken) {
                return res.status(400).json({ error: 'Phone verification is required. Please verify your WhatsApp number before registering.', requiresOtp: true });
            }
            try {
                const decoded = jwt.verify(phoneVerifiedToken, process.env.JWT_SECRET, { algorithms: ['HS256'] });
                // Ensure the verified phone matches the phone in the registration request
                const submittedNormalized = otpStore.normalizePhone(phone || '');
                const tokenNormalized = decoded.normalized || otpStore.normalizePhone(decoded.verifiedPhone || '');
                if (submittedNormalized !== tokenNormalized) {
                    return res.status(400).json({ error: 'Phone number mismatch. Please verify the same number you are registering with.' });
                }
            } catch (jwtErr) {
                return res.status(400).json({ error: 'Phone verification has expired or is invalid. Please verify your WhatsApp number again.', requiresOtp: true });
            }
        }

        // 2. Enforce Mandatory Phone
        if (!phone) {
            return res.status(400).json({ error: 'WhatsApp Phone number is required for registration.' });
        }

        // 3. Enforce Minimum Password Length
        const minLen = securityConfig?.minPasswordLength || 6;
        if (password.length < minLen) {
            return res.status(400).json({ error: `Password must be at least ${minLen} characters long.` });
        }

        // A deleted account's email and phone can be used again: the old record lets go of them
        const normalizedPhone = otpStore.normalizePhone(phone);
        await require('../services/AccountDeletion').releaseDeletedIdentity({ email, phones: [phone, normalizedPhone, `+${normalizedPhone}`] });

        // Check if user exists
        let user = await User.findOne({ where: { email } });
        if (user) {
            return res.status(400).json({ error: 'An account with this email address already exists.' });
        }

        let phoneUser = await User.findOne({
            where: {
                [Op.or]: [
                    { phone: phone },
                    { phone: normalizedPhone },
                    { phone: `+${normalizedPhone}` }
                ]
            }
        });
        if (phoneUser) {
            return res.status(400).json({ error: 'An account with this phone number already exists.' });
        }

        // Lookup Referrer (user-to-user referral)
        let referredBy = null;
        let isReferredByTechPartner = false;
        if (ref) {
            const referrer = await User.findOne({ where: { referralCode: ref } });
            if (referrer) {
                referredBy = referrer.id;
                if (referrer.techPartnerStatus === 'approved') {
                    isReferredByTechPartner = true;
                }
            }
        }

        // Lookup B2B Tech Partner (if user came via ?partner=CODE)
        let techPartnerId = null;
        if (partnerCode) {
            const TechPartner = require('../models/TechPartner');
            const partner = await TechPartner.findOne({ where: { code: partnerCode.toUpperCase(), enabled: true } });
            if (partner) {
                techPartnerId = partner.id;
                isReferredByTechPartner = true;
                // Increment signup counter on the partner
                partner.totalSignups = (partner.totalSignups || 0) + 1;
                await partner.save();
            }
        }

        // Generate unique referral code
        // We'll use a clean 8-char random string or just truncate a UUID
        const crypto = require('crypto');
        const randomStr = crypto.randomBytes(4).toString('hex').toUpperCase(); // e.g. "A1B2C3D4"
        const ownReferralCode = `${name.replace(/[^a-zA-Z0-9]/g, '').substring(0, 4).toUpperCase()}${randomStr}`;

        // Hash Password
        const salt = await bcrypt.genSalt(10);
        const hashedPassword = await bcrypt.hash(password, salt);

        // Get default plan
        const Plan = require('../models/Plan');
        const defaultPlan = await Plan.findOne({ where: { isDefault: true } });

        let assignedPlan = defaultPlan ? defaultPlan.name : 'Free';
        let planExpiry = null;
        let planStatus = 'Active';

        // Auto-Trial for direct signups:
        const { isPaidPlan, isPlanPurchasable } = require('../utils/planRules');
        // Only plans that can be bought (public or the default plan, never internal) may be picked at
        // sign-up. An unknown/hidden plan id is treated as a plain direct sign-up (default plan).
        let requestedPlanObj = null;
        if (selectedPlan) {
            const pickedPlan = await Plan.findByPk(selectedPlan);
            if (!pickedPlan || !isPlanPurchasable(pickedPlan, null)) {
                if (pickedPlan) console.warn(`[SECURITY] register: ignored non-purchasable selectedPlan '${pickedPlan.name}'`);
                selectedPlan = null;
            } else {
                requestedPlanObj = pickedPlan;
            }
        }
        if (!selectedPlan && defaultPlan) {
            if (isPaidPlan(defaultPlan)) {
                let trialDaysToGive = defaultPlan.trialDays || 0;
                if (isReferredByTechPartner) {
                    trialDaysToGive = 30; // 1-Month Extended License for Tech Partner referrals
                }

                if (trialDaysToGive > 0) {
                    // Auto-activate trial for default paid plan
                    assignedPlan = defaultPlan.name;
                    planStatus = 'Trial';
                    planExpiry = new Date();
                    planExpiry.setDate(planExpiry.getDate() + trialDaysToGive);
                } else {
                    // No trial available, push to pending checkout
                    assignedPlan = 'Free'; 
                    planStatus = 'Pending';
                    planExpiry = new Date();
                }
            } else {
                assignedPlan = defaultPlan.name;
                planStatus = 'Active';
                planExpiry = null;
            }
        }

        // Plan assignment: if user requested a trial and plan supports it, activate trial immediately.
        // Otherwise keep them on Free until checkout succeeds (Option 1 policy).
        //
        // SEC: a user who picked a plan but did not start a trial must NOT be given the default
        // plan for free. If the default plan is paid, they go to 'Pending' (same state as a direct
        // sign-up with no trial): the app is locked and the client sends them to checkout for the
        // plan they picked (the response below returns that plan when status is Pending).
        // If the default plan is free (or there is none), they start on it as before.
        const keepUnpaidUntilCheckout = () => {
            if (defaultPlan && isPaidPlan(defaultPlan)) {
                assignedPlan = 'Free';
                planStatus = 'Pending';
                planExpiry = new Date();
            } else {
                assignedPlan = defaultPlan ? defaultPlan.name : 'Free';
                planStatus = 'Active';
                planExpiry = null;
            }
        };
        if (selectedPlan) {
            // A picked plan is never activated at sign-up, not even with ?trial=true. The user
            // is sent to checkout and chooses there to pay or start the one-time trial
            // (POST /api/billing/start-trial, which enforces hasUsedTrial). One code path, one rule.
            keepUnpaidUntilCheckout();
        }

        // Check if this is the very first user in the system
        const userCount = await User.count();
        const isFirstUser = userCount === 0;

        // Build consent log — capture which policy versions the user agreed to at signup
        let consentLog = null;
        try {
            const consentPolicies = Array.isArray(req.body.consentPolicies) ? req.body.consentPolicies : ['privacy', 'terms'];
            const landingSettings = await LandingPage.findOne();
            // Pages nobody has edited since versioning was added have no version yet: give them v1.0 and
            // archive their text now, so the record says "v1.0" (not "unknown") and the text stays viewable.
            const { ensureBaselineVersions, TRACKED_POLICY_KEYS } = require('../utils/policyVersions');
            const versions = await ensureBaselineVersions(landingSettings, consentPolicies.filter(k => TRACKED_POLICY_KEYS.includes(k)));
            consentLog = {
                registeredAt: new Date().toISOString(),
                ip: req.ip || req.headers['x-forwarded-for'] || null,
                policies: consentPolicies,
                privacyVersion: versions.privacy?.version || null,
                termsVersion: versions.terms?.version || null,
                allVersions: consentPolicies.reduce((acc, key) => {
                    acc[key] = versions[key]?.version || null;
                    return acc;
                }, {})
            };
        } catch (consentErr) {
            console.error('[REGISTER] Failed to build consent log:', consentErr.message);
        }

        // Create User with assigned plan
        user = await User.create({
            name, email, password: hashedPassword,
            plan: assignedPlan,
            planExpiry: planExpiry,
            planStatus: planStatus,
            // Mark trial as used if they started one during registration to prevent double-trials
            hasUsedTrial: planStatus === 'Trial',
            referralCode: ownReferralCode,
            referredBy,
            // Company from the sign-up form; the same field is shown and edited in Settings > My Profile
            company: (typeof req.body.company === 'string' && req.body.company.trim()) ? req.body.company.trim().slice(0, 100) : null,
            phone: phone, // Save the phone number
            jobTitle: req.body.jobTitle || null,
            techPartnerId: techPartnerId,
            isAdmin: isFirstUser, // Automatically make first user the superadmin
            lastLogin: new Date(),
            consentLog
        });

        // ==========================================
        // OFFICIAL APP CRM AUTO-SYNC HOOK
        // ==========================================
        try {
            const SystemConfig = require('../models/SystemConfig');
            const sysConfig = await SystemConfig.getCachedConfig();
            const linkedAdminId = sysConfig?.settings?.linkedAdminUserId;

            if (linkedAdminId && user.id !== linkedAdminId) {
                const Contact = require('../models/Contact');
                // Normalize phone to digits-only for consistent storage and lookup
                const normalizedUserPhone = String(user.phone || '').replace(/\D/g, '');
                // Ensure duplicate contacts aren't created for same phone under the linked account
                await findOrCreateRow(Contact, {
                    where: { userId: linkedAdminId, phone: normalizedUserPhone },
                    defaults: {
                        userId: linkedAdminId,
                        name: user.name,
                        phone: normalizedUserPhone,  // always store as digits-only
                        email: user.email,
                        tags: ['App User', planStatus === 'Trial' ? `Plan: ${user.plan} (Trial)` : `Plan: ${user.plan}`]
                    }
                });
            }
        } catch (syncErr) {
            console.error("Auto-sync to linked CRM failed:", syncErr);
            // Non-blocking, continue registration
        }
        // ==========================================

        // ==========================================
        // WELCOME WHATSAPP NOTIFICATION
        // ==========================================
        try {
            const welcomeConfig = notificationTemplates?.whatsapp?.newUser;
            if (welcomeConfig?.enabled && user.phone && welcomeConfig.templateName) {
                const cleanPhone = user.phone.replace(/\D/g, '');
                if (cleanPhone) {
                    const contextMap = {
                        '{name}': user.name || 'User',
                        '{email}': user.email || 'No Email',
                        '{app_name}': appName
                    };

                    let parameters = [];
                    if (welcomeConfig.selectedVariables && welcomeConfig.selectedVariables.length > 0) {
                        parameters = welcomeConfig.selectedVariables.map(v => ({
                            type: 'text',
                            text: contextMap[v] || 'N/A'
                        }));
                    } else {
                        // Fallback legacy
                        parameters = [
                            { type: 'text', text: user.name || 'User' },
                            { type: 'text', text: user.email || 'No Email' },
                            { type: 'text', text: appName }
                        ];
                    }

                    const components = [
                        {
                            type: 'body',
                            parameters: parameters
                        }
                    ];
                    const result = await sendSystemMessage(cleanPhone, 'template', {
                        templateName: welcomeConfig.templateName,
                        languageCode: welcomeConfig.languageCode || 'en',
                        components
                    }, { source: 'platform_message' });
                    if (result.success) {
                        console.log(`[REGISTER] Welcome WhatsApp sent to ${cleanPhone} for user ${user.email}`);
                    } else {
                        console.warn(`[REGISTER] Welcome WhatsApp failed for ${user.email}:`, result.error);
                    }
                }
            }
        } catch (waMsgErr) {
            console.error('[REGISTER] Welcome WhatsApp notification failed:', waMsgErr.message);
        }
        // ==========================================

        // Log Activity
        await logActivity(req, 'User Registered', `New user registration: ${email} - Plan: ${assignedPlan}`);

        // Prepare Notification Message
        let notifyMessage = `New User: ${name} (${email}) registered.`;
        if (referredBy) {
            const referrer = await User.findByPk(referredBy);
            if (referrer) notifyMessage = `New User: ${name} joined via Referral (${referrer.name}).`;
        } else if (techPartnerId) {
            const TechPartner = require('../models/TechPartner');
            const partner = await TechPartner.findByPk(techPartnerId);
            if (partner) notifyMessage = `New User: ${name} joined via Partner (${partner.name}).`;
        }

        const intendedPlan = requestedPlanObj ? requestedPlanObj.name : assignedPlan;

        // Notify Admin
        await AdminNotification.create({
            type: 'USER_REGISTER',
            message: notifyMessage,
            data: { userId: user.id, email: user.email, plan: intendedPlan }
        });

        // 🚨 WHATSAPP ADMIN NOTIFICATION 🚨
        try {
            await sendAdminAlert('user_registered', notifyMessage, {
                name: user.name || 'Unknown',
                email: user.email || 'No Email'
            });
        } catch (err) {
            console.error('[REGISTER] Admin WA alert failed:', err);
        }

        // Set HttpOnly cookie and return user data (no token in response body)
        const token = generateToken(user, { mobile: false });
        setAuthCookies(res, token);
        // Fetch the actual assigned plan details to return to frontend
        let returnedPlanDetails = await Plan.findOne({ where: { name: assignedPlan } });
        if (user.planStatus === 'Pending') {
            if (!selectedPlan && defaultPlan) {
                returnedPlanDetails = defaultPlan;
            } else if (selectedPlan) {
                returnedPlanDetails = await Plan.findByPk(selectedPlan);
            }
        }

        // No free tier (decision #1): a freshly registered account has no active
        // plan yet (Pending), so the client walls it to checkout. Trials are exempt.
        const { getAccountPlan } = require('../services/accountPlan');
        const regAcct = await getAccountPlan(user);

        res.json({
            user: {
                id: user.id,
                name: user.name,
                email: user.email,
                phone: user.phone || '',
                company: user.company || '',
                plan: user.plan,
                planId: user.planId,
                planStatus: user.planStatus,
                planExpiry: user.planExpiry,
                planDetails: returnedPlanDetails || null,
                requiresCheckout: !user.isAdmin && regAcct.isUnpaid && regAcct.planStatus !== 'Trial',
                isAdmin: user.isAdmin,
                createdAt: user.createdAt,
                lastLogin: user.lastLogin,
                parentUserId: user.parentUserId,
                teamPolicy: user.teamPolicy,
                selectedPlan: selectedPlan || null
            }
        });

    } catch (err) {
        console.error('[REGISTER] Error:', err);
        res.status(500).json({ error: 'Registration failed. Please try again.' });
    }
});

// Shared login handler for both the web and mobile endpoints.
// Credentials and all account checks are identical; the ONLY differences are:
//   - web  (/login):        protected by Turnstile, token delivered as HttpOnly cookie only.
//   - mobile (/mobile-login): no Turnstile (native apps can't render it), token ALSO
//                             returned in the JSON body so the app can store a Bearer token.
// `includeTokenInBody` controls that one behaviour.
async function handleLogin(req, res, { includeTokenInBody = false } = {}) {
    try {
        let { email, password } = req.body;
        if (email) email = email.trim().toLowerCase();

        // #37 — per-account lockout, independent of IP. Checked before any password work so
        // a brute-force spray from many IPs can't keep guessing a single account.
        const lock = await loginLockout.checkLocked(email);
        if (lock.locked) {
            return res.status(429).json({
                error: `Too many failed login attempts for this account. Please try again in ${Math.ceil(lock.retryAfterSec / 60)} minute(s).`,
            });
        }

        // Check user
        const user = await User.findOne({ where: { email } });
        if (!user) {
            await loginLockout.recordFailure(email);
            return res.status(400).json({ error: 'Invalid Credentials' });
        }

        // Team enable/disable: a member suspended by their owner can't sign in.
        if (user.parentUserId && user.teamMemberDisabled) {
            const owner = await User.findByPk(user.parentUserId, { attributes: ['company', 'name'] });
            const ownerLabel = (owner && (owner.company || owner.name)) || 'the account owner';
            return res.status(403).json({ error: `Your access has been disabled by ${ownerLabel}. Please contact them to restore it.` });
        }

        // Block access for deleted or suspended accounts
        if (user.status === 'deleted') {
            return res.status(401).json({ error: 'This account no longer exists.' });
        }
        if (user.status === 'suspended') {
            return res.status(403).json({ error: user.deletionScheduledFor
                ? 'This account has been closed. Please contact support if you want it restored.'
                : 'Your account has been suspended. Please contact support.' });
        }
        // A team member can't sign in to a closed workspace.
        if (user.parentUserId) {
            const owner = await User.findByPk(user.parentUserId, { attributes: ['status'] });
            if (owner && (owner.status === 'deleted' || owner.status === 'suspended')) {
                return res.status(403).json({ error: 'This workspace has been closed. Please contact the account owner.' });
            }
        }

        // Check password
        const isMatch = await bcrypt.compare(password, user.password);
        if (!isMatch) {
            await loginLockout.recordFailure(email);
            return res.status(400).json({ error: 'Invalid Credentials' });
        }

        // Successful auth — clear this account's failed-attempt record (#37).
        await loginLockout.clearFailures(email);

        // Update lastLogin
        user.lastLogin = new Date();
        await user.save();

        // Log Activity
        // Manually attach user to req for logger since this is a public route
        req.user = user;
        await logActivity(req, 'User Login', `User logged in successfully`);

        // Fetch Plan Details — owner-aware (team members inherit the owner's plan).
        const { getAccountPlan } = require('../services/accountPlan');
        const acct = await getAccountPlan(user);
        const planDetails = acct.plan;

        // Set HttpOnly cookie (web) — harmless for mobile, which ignores it.
        const token = generateToken(user, { mobile: includeTokenInBody });
        setAuthCookies(res, token);

        const payload = {
            user: {
                id: user.id,
                name: user.name,
                email: user.email,
                phone: user.phone || '',
                company: user.company || '',
                plan: user.plan,
                planId: user.planId,
                planStatus: user.planStatus,
                planExpiry: user.planExpiry,
                planDetails: planDetails || null,
                // No free tier (decision #1): wall accounts with no active plan.
                requiresCheckout: !user.isAdmin && acct.isUnpaid && acct.planStatus !== 'Trial',
                isAdmin: user.isAdmin,
                createdAt: user.createdAt,
                lastLogin: user.lastLogin,
                parentUserId: user.parentUserId,
                teamPolicy: user.teamPolicy
            }
        };
        // Mobile/native clients can't use the HttpOnly cookie, so hand them the access
        // token plus a long-lived refresh token (used to silently renew the access token).
        if (includeTokenInBody) {
            payload.token = token;
            payload.refreshToken = generateRefreshToken(user);
        }

        res.json(payload);

    } catch (err) {
        console.error('[LOGIN] Error:', err);
        res.status(500).json({ error: 'Login failed. Please try again.' });
    }
}

// LOGIN (web) — Turnstile-protected, cookie-based.
router.post('/login', authLimiter, verifyTurnstile, (req, res) => handleLogin(req, res, { includeTokenInBody: false }));

// MOBILE LOGIN — same credentials, no Turnstile, returns the JWT in the body for
// Bearer-token auth from the OneDash mobile app.
router.post('/mobile-login', authLimiter, (req, res) => handleLogin(req, res, { includeTokenInBody: true }));

// MOBILE REFRESH — mint a fresh access token (and a rotated refresh token).
// Accepts EITHER a long-lived refresh token (new app: body.refreshToken or the
// x-refresh-token header) OR, for backward compatibility with already-installed app
// builds, a still-valid access token in the Authorization: Bearer header.
// A deleted/suspended user, a revoked session, or an expired/invalid token is refused
// with 401 so the app asks the user to sign in.
router.post('/mobile-refresh', async (req, res) => {
    try {
        const refreshToken = req.body?.refreshToken || req.header('x-refresh-token');
        const bearer = req.header('Authorization')?.replace('Bearer ', '') || req.header('x-auth-token');
        const presented = refreshToken || bearer;
        if (!presented) {
            return res.status(401).json({ error: 'No refresh token provided.', code: 'SESSION_INVALID' });
        }

        let decoded;
        try {
            decoded = jwt.verify(presented, process.env.JWT_SECRET, { algorithms: ['HS256'] });
        } catch {
            return res.status(401).json({ error: 'Session expired. Please sign in again.', code: 'SESSION_INVALID' });
        }

        // When a refresh token is used it MUST be of type 'refresh'; a bare access token
        // is accepted only on the legacy Bearer path (no type marker).
        if (refreshToken && decoded.type !== 'refresh') {
            return res.status(401).json({ error: 'Invalid refresh token.', code: 'SESSION_INVALID' });
        }

        const user = await User.findByPk(decoded.user?.id);
        if (!user || user.status === 'deleted') {
            return res.status(401).json({ error: 'This account no longer exists.', code: 'SESSION_INVALID' });
        }
        if (user.status === 'suspended') {
            return res.status(401).json({ error: 'Your account has been suspended.', code: 'SESSION_INVALID' });
        }
        // Honour per-user session revocation (password change / log out everywhere).
        if (user.sessionsRevokedAt) {
            const revokedAtSec = Math.floor(new Date(user.sessionsRevokedAt).getTime() / 1000);
            if ((decoded.iat || 0) < revokedAtSec) {
                return res.status(401).json({ error: 'Session ended. Please sign in again.', code: 'SESSION_INVALID' });
            }
        }

        res.json({
            token: generateToken(user, { mobile: true }),
            refreshToken: generateRefreshToken(user) // rotate
        });
    } catch (err) {
        console.error('[MOBILE REFRESH] Error:', err);
        res.status(500).json({ error: 'Could not refresh the session.' });
    }
});

// LOGOUT — Clear HttpOnly auth cookies
router.post('/logout', (req, res) => {
    clearAuthCookies(res);
    res.json({ success: true, message: 'Logged out successfully' });
});

// GET ME (Current User)
router.get('/me', require('../middleware/auth'), async (req, res) => {
    try {
        const user = await User.findByPk(req.user.realId || req.user.id, {
            attributes: { exclude: ['password', 'fbAccessToken', 'metaAdsToken', 'inviteToken'] }
        });
        if (!user) {
            return res.status(404).json({ error: 'User not found' });
        }

        const { getAccountPlan } = require('../services/accountPlan');
        const acct = await getAccountPlan(user);
        const planDetails = acct.plan;

        const userData = user.toJSON();
        // The WhatsApp number and its status come from the account table (services/whatsappAccounts)
        Object.assign(userData, await require('../services/whatsappAccounts').userFieldsOf(user.id, user));
        userData.planDetails = planDetails || null;
        // #62/#33 — the client gates its UI from the SAME capability source the server
        // enforces, so the two can never drift. req.user carries the ACTING member's role
        // (owner/admin/editor/viewer/custom) and parent/admin flags from the auth middleware.
        userData.capabilities = capabilitiesFor({
            isAdmin: req.user.isAdmin,
            parentUserId: req.user.parentUserId,
            teamRole: req.user.teamRole,
            teamPolicy: req.user.teamPolicy // the owner's "Manage team" switch for an admin member
        });
        // No free tier (decision #1): flag an account whose governing subscription
        // (the owner's, for a team member) resolves to no active plan, so the client
        // walls it to checkout. Trials and admins are exempt. Shared rule (#32).
        const { appRequiresCheckout } = require('../services/planAccess');
        userData.requiresCheckout = appRequiresCheckout(acct, { isAdmin: user.isAdmin });

        // Team members see dates in the workspace owner's time zone (the one reports and plan limits use)
        if (user.parentUserId) {
            userData.timezone = await require('../services/outbound/time').getAccountTimezone(user.parentUserId);
        }

        // Preserve impersonation flag if present
        if (req.user.origRole === 'Admin') {
            userData.origRole = 'Admin';
        }

        res.json(userData);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// UPDATE PROFILE (Current User)
router.put('/profile', require('../middleware/auth'), async (req, res) => {
    try {
        const { name, phone, company } = req.body;

        const user = await User.findByPk(req.user.realId || req.user.id);
        if (!user) {
            return res.status(404).json({ error: 'User not found' });
        }

        // Update allowed fields
        if (name) user.name = name;
        if (phone !== undefined) user.phone = phone; // Allow empty string
        if (company !== undefined) user.company = company; // Allow empty string

        await user.save();

        // Log Activity
        await logActivity(req, 'Profile Updated', `User updated their profile: ${user.email}`);

        // Return updated user without password
        const updatedUser = await User.findByPk(req.user.realId || req.user.id, {
            attributes: { exclude: ['password', 'fbAccessToken', 'metaAdsToken', 'inviteToken'] }
        });

        const userData = updatedUser.toJSON();
        Object.assign(userData, await require('../services/whatsappAccounts').userFieldsOf(updatedUser.id, updatedUser));
        
        // Preserve impersonation flag if present
        if (req.user.origRole === 'Admin') {
            userData.origRole = 'Admin';
        }

        res.json(userData);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// GET BILLING PROFILE (Current User)
router.get('/billing-profile', require('../middleware/auth'), async (req, res) => {
    try {
        const user = await User.findByPk(req.user.realId || req.user.id, {
            attributes: ['id', 'billingProfile']
        });
        if (!user) return res.status(404).json({ error: 'User not found' });
        res.json({ billingProfile: user.billingProfile || {} });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// UPDATE BILLING PROFILE (Current User)
router.patch('/billing-profile', require('../middleware/auth'), async (req, res) => {
    try {
        const { billingProfile } = req.body;
        if (!billingProfile || typeof billingProfile !== 'object') {
            return res.status(400).json({ error: 'billingProfile object is required' });
        }

        const user = await User.findByPk(req.user.realId || req.user.id);
        if (!user) return res.status(404).json({ error: 'User not found' });

        // Sanitize: only allow known fields
        const allowed = ['company', 'gstin', 'pan', 'address', 'state', 'stateCode', 'country', 'pincode', 'phone'];
        const sanitized = {};
        allowed.forEach(k => { if (billingProfile[k] !== undefined) sanitized[k] = String(billingProfile[k]).trim(); });

        const required = ['company', 'gstin', 'address', 'state', 'country', 'pincode'];
        for (const reqField of required) {
            const finalValue = sanitized[reqField] !== undefined ? sanitized[reqField] : (user.billingProfile?.[reqField] || '');
            if (!finalValue) {
                return res.status(400).json({ error: `Please provide your ${reqField} to save billing details.` });
            }
        }

        // Validate GSTIN format if provided (15 alphanumeric characters)
        if (sanitized.gstin && !/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/i.test(sanitized.gstin)) {
            // Soft warning only — don't hard-fail (user may be typing)
            console.warn('[BILLING PROFILE] Non-standard GSTIN format:', sanitized.gstin);
        }

        user.billingProfile = { ...(user.billingProfile || {}), ...sanitized };
        user.changed('billingProfile', true);
        await user.save();

        await logActivity(req, 'Billing Profile Updated', `User updated billing details: ${user.email}`);
        res.json({ success: true, billingProfile: user.billingProfile });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// UPDATE PASSWORD (Current User)
router.put('/password', require('../middleware/auth'), async (req, res) => {
    try {
        const { currentPassword, newPassword } = req.body;

        const user = await User.findByPk(req.user.realId || req.user.id);
        if (!user) {
            return res.status(404).json({ error: 'User not found' });
        }

        // Enforce Minimum Password Length
        const adminUser = await getPlatformOwner();
        let minLen = 6;
        if (adminUser) {
            const adminSettings = await Settings.findOne({ where: { userId: adminUser.id } });
            if (adminSettings?.securityConfig?.minPasswordLength) {
                minLen = adminSettings.securityConfig.minPasswordLength;
            }
        }

        if (newPassword.length < minLen) {
            return res.status(400).json({ error: `New password must be at least ${minLen} characters long.` });
        }

        const isMatch = await bcrypt.compare(currentPassword, user.password);
        if (!isMatch) {
            return res.status(400).json({ error: 'Incorrect current password' });
        }

        const salt = await bcrypt.genSalt(10);
        user.password = await bcrypt.hash(newPassword, salt);
        // #7: End every existing session (any token issued before now is rejected by the
        // auth middleware), so a changed password can no longer leave old logins active.
        user.sessionsRevokedAt = new Date();
        await user.save();

        // Keep the CURRENT device signed in by issuing a fresh token dated now — its
        // whole-second iat is not before sessionsRevokedAt, so it survives the revocation.
        const freshToken = generateToken(user, { mobile: false });
        setAuthCookies(res, freshToken);

        // Log Activity
        await logActivity(req, 'Password Changed', `User changed their password: ${user.email}`);

        // Return the fresh token too so a mobile/native client can replace its stored one.
        res.json({ message: 'Password updated successfully', token: freshToken });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// DELETE MY ACCOUNT — Soft Delete
// Preserves ALL admin reporting data (Transaction, AiTokenLog, MessageLog, ActivityLog)
// while removing operational content and blocking login.
// Immediate self-deletion was replaced by the 90-day grace flow (POST /api/account/deletion with the
// password), used by both the web and the mobile app. Kept as a clear error for old clients.
router.delete('/me', require('../middleware/auth'), (req, res) => {
    res.status(410).json({ error: 'Account deletion now has a 90-day grace period. Use Settings → Delete Account.' });
});

module.exports = router;
