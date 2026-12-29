const express = require('express');
const { GRAPH_URL } = require('../config/metaGraph');
const router = express.Router();
const SystemConfig = require('../models/SystemConfig');
const Message = require('../models/Message');
const { findOrCreateRow } = require('../utils/findOrCreateRow');
const auth = require('../middleware/auth');
const admin = require('../middleware/admin');
const fs = require('fs');
const path = require('path');
const { sequelize } = require('../config/database');

const axios = require('axios');
const logActivity = require('../utils/logger'); // Import Logger
const logFiles = require('../utils/logFiles');

// Middleware: Ensure Super Admin (skipped for now, using standard admin)
const superAdmin = [auth, admin];

// ── Security: Mask sensitive values before sending to client ──
const MASK = '••••••••';
const isMasked = (val) => typeof val === 'string' && val.startsWith('••••••••');

const maskSecret = (value) => {
    if (!value || typeof value !== 'string') return value;
    if (value.length <= 4) return MASK;
    return MASK + value.slice(-4);
};

const maskSystemConfigForClient = (config) => {
    const json = config.toJSON ? config.toJSON() : { ...config };

    // Mask S3 storage credentials
    if (json.settings?.storage?.s3) {
        const s3 = json.settings.storage.s3;
        if (s3.accessKeyId) s3.accessKeyId = maskSecret(s3.accessKeyId);
        if (s3.secretAccessKey) s3.secretAccessKey = maskSecret(s3.secretAccessKey);
    }

    // Mask Google OAuth credentials
    if (json.integrations?.google) {
        const g = json.integrations.google;
        if (g.clientSecret) g.clientSecret = maskSecret(g.clientSecret);
    }

    return json;
};

// The invoice panel's "next number" box reads settings.invoiceConfig.currentInvoiceSequence: filled in here from
// InvoiceCounters (5g). It is not stored in the settings (removed in migration 0020).
async function showInvoiceCounter(json) {
    const ic = json?.settings?.invoiceConfig;
    if (!ic || typeof ic !== 'object') return;
    const { readInvoiceCounter } = require('../utils/invoiceNumber');
    const next = await readInvoiceCounter();
    if (next != null) ic.currentInvoiceSequence = next;
}

// @route   GET /api/system
// @desc    Get full system config
router.get('/', superAdmin, async (req, res) => {
    try {
        const config = await SystemConfig.getConfig();
        const configJson = maskSystemConfigForClient(config);
        await showInvoiceCounter(configJson);

        // Attach linked admin user details
        if (configJson.settings && configJson.settings.linkedAdminUserId) {
            const User = require('../models/User');
            const linkedUser = await User.findByPk(configJson.settings.linkedAdminUserId, {
                attributes: ['id', 'name', 'email', 'phone', 'plan']
            });
            configJson.linkedAdminUser = linkedUser;
        }

        res.json(configJson);
    } catch (err) {
        console.error(err);
        res.status(500).send('Server Error');
    }
});

// @route   GET /api/system/referral-stats
// @desc    Get aggregate stats for Referrals program
router.get('/referral-stats', superAdmin, async (req, res) => {
    try {
        const User = require('../models/User');
        const ReferralReward = require('../models/ReferralReward');

        // Total users joined via referral (referredBy is not null)
        const totalJoined = await User.count({ where: { referredBy: { [require('sequelize').Op.not]: null } } });

        // Total rewards given 
        const totalRewards = await ReferralReward.count();

        // Unique referrers (people who have referred someone)
        const uniqueReferrers = await User.count({
            distinct: true,
            col: 'referredBy',
            where: { referredBy: { [require('sequelize').Op.not]: null } }
        });

        res.json({ totalJoined, totalRewards, uniqueReferrers });
    } catch (err) {
        console.error('Referral Stats Error:', err);
        res.status(500).json({ error: 'Server Error' });
    }
});

// @route   PUT /api/system/settings
// @desc    Update system settings (Maintenance, Announcement, etc)
router.put('/settings', superAdmin, async (req, res) => {
    try {
        const config = await SystemConfig.getConfig();

        // Update fields if present in body
        if (req.body.maintenanceMode !== undefined) config.maintenanceMode = req.body.maintenanceMode;
        if (req.body.throughputLimit !== undefined) config.throughputLimit = req.body.throughputLimit;
        if (req.body.version !== undefined) config.version = req.body.version;
        if (req.body.globalAnnouncement) config.globalAnnouncement = req.body.globalAnnouncement;
        if (req.body.ipBlacklist) config.ipBlacklist = req.body.ipBlacklist;
        if (req.body.menuOrder) config.menuOrder = req.body.menuOrder;
        if (req.body.integrations) {
            // Preserve existing Google clientSecret if client sent back masked value
            const existingIntegrations = config.integrations || {};
            const safeIntegrations = { ...req.body.integrations };
            if (safeIntegrations.google?.clientSecret && isMasked(safeIntegrations.google.clientSecret)) {
                safeIntegrations.google.clientSecret = existingIntegrations.google?.clientSecret || '';
            }
            config.integrations = { ...existingIntegrations, ...safeIntegrations };
        }
        if (req.body.settings) {
            // ── Deep-merge settings to prevent one panel overwriting another's data ──
            // Shallow spread ({ ...existingSettings, ...safeSettings }) blows away nested
            // objects like invoiceConfig.ccNumbers when another panel saves a different key.
            // Deep merge recursively combines objects at every level.
            const existingSettings = config.settings || {};
            const safeSettings = { ...req.body.settings };

            // The invoice counter lives in InvoiceCounters (5g) and is set through PUT /api/invoices/counter.
            // Pages send back the value from when they loaded; taking it would reuse invoice numbers.
            if (safeSettings.invoiceConfig && typeof safeSettings.invoiceConfig === 'object') {
                safeSettings.invoiceConfig = { ...safeSettings.invoiceConfig };
                delete safeSettings.invoiceConfig.currentInvoiceSequence;
            }

            // Preserve masked S3 secrets
            if (safeSettings.storage?.s3) {
                const existingS3 = existingSettings.storage?.s3 || {};
                if (safeSettings.storage.s3.accessKeyId && isMasked(safeSettings.storage.s3.accessKeyId)) {
                    safeSettings.storage.s3.accessKeyId = existingS3.accessKeyId || '';
                }
                if (safeSettings.storage.s3.secretAccessKey && isMasked(safeSettings.storage.s3.secretAccessKey)) {
                    safeSettings.storage.s3.secretAccessKey = existingS3.secretAccessKey || '';
                }
            }

            // Deep merge: for each key in safeSettings, if both values are plain objects
            // (not arrays), merge recursively; otherwise take the incoming value.
            function deepMerge(target, source) {
                const result = { ...target };
                for (const key of Object.keys(source)) {
                    const tv = target[key];
                    const sv = source[key];
                    if (
                        sv !== null && typeof sv === 'object' && !Array.isArray(sv) &&
                        tv !== null && typeof tv === 'object' && !Array.isArray(tv)
                    ) {
                        result[key] = deepMerge(tv, sv);
                    } else {
                        result[key] = sv;
                    }
                }
                return result;
            }

            config.settings = deepMerge(existingSettings, safeSettings);
            config.changed('settings', true);
            const cacheManager = require('../utils/cacheManager');
            cacheManager.invalidate('public_settings');
        }

        await config.save();

        await logActivity(req, 'System Settings Update', 'Admin updated global system configuration');

        // Return masked version — secrets are never sent to the browser
        const savedJson = maskSystemConfigForClient(config);
        await showInvoiceCounter(savedJson);
        res.json(savedJson);
    } catch (err) {
        console.error(err);
        res.status(500).send('Server Error');
    }
});

let cachedAiModels = null;
let lastAiModelFetch = 0;

// @route   GET /api/system/ai-models
// @desc    Get live list of Gemini models directly from Google API
router.get('/ai-models', superAdmin, async (req, res) => {
    try {
        const apiKey = process.env.GEMINI_API_KEY;
        if (!apiKey) return res.json({ error: 'No API Key configured', models: [] });

        // Cache for 1 hour
        if (cachedAiModels && (Date.now() - lastAiModelFetch < 3600000)) {
            return res.json({ models: cachedAiModels });
        }

        const response = await axios.get(`https://generativelanguage.googleapis.com/v1beta/models?key=${apiKey}`);
        
        const models = (response.data.models || [])
            .filter(m => m.supportedGenerationMethods?.includes('generateContent'))
            .map(m => m.name.replace('models/', ''));

        cachedAiModels = models;
        lastAiModelFetch = Date.now();

        res.json({ models });
    } catch (err) {
        console.error('Error fetching AI models:', err.response?.data || err.message);
        // Fallback to static list if API fetch fails
        res.status(500).json({ 
            error: 'Failed to fetch models', 
            models: ['gemini-2.5-flash-lite', 'gemini-2.5-flash', 'gemini-2.5-pro'] 
        });
    }
});



// @route   GET /api/system/status
// @desc    Get public system status (Announcement, Maintenance) - Accessible to all logged in users
router.get('/status', auth, async (req, res) => {
    try {
        const config = await SystemConfig.getCachedConfig();
        res.json({
            maintenanceMode: config.maintenanceMode,
            globalAnnouncement: config.globalAnnouncement,
            version: config.version,
            menuOrder: config.menuOrder
        });
    } catch (err) {
        console.error(err);
        res.status(500).send('Server Error');
    }
});

// @route   GET /api/system/invoice-config
// @desc    Get invoice/taxation config for authenticated users (read-only, no sensitive data)
router.get('/invoice-config', auth, async (req, res) => {
    try {
        const config = await SystemConfig.getCachedConfig();
        const ic = config?.settings?.invoiceConfig || {};
        res.json({ settings: { invoiceConfig: ic } });
    } catch (err) {
        console.error(err);
        res.status(500).send('Server Error');
    }
});

// @route   GET /api/system/manual-payment-config
// @desc    Get manual payment (bank transfer) settings for authenticated users (checkout page)
router.get('/manual-payment-config', auth, async (req, res) => {
    try {
        const config = await SystemConfig.getCachedConfig();
        const mp = config?.settings?.manualPayment || {};
        res.json({ manualPayment: mp });
    } catch (err) {
        console.error(err);
        res.status(500).send('Server Error');
    }
});

// @route   PUT /api/system/manual-payment-config
// @desc    Save manual payment (bank transfer) config (superadmin only)
router.put('/manual-payment-config', superAdmin, async (req, res) => {
    try {
        const config = await SystemConfig.getConfig();
        const existingSettings = config.settings || {};
        config.settings = {
            ...existingSettings,
            manualPayment: req.body
        };
        config.changed('settings', true);
        await config.save();
        const cacheManager = require('../utils/cacheManager');
        cacheManager.invalidate('public_settings');
        res.json({ success: true, manualPayment: config.settings.manualPayment });
    } catch (err) {
        console.error('Manual Payment Config Save Error:', err);
        res.status(500).send('Server Error');
    }
});

// @route   GET /api/system/crm-data
// @desc    Get linked CRM team members, templates, and tags for AI Chatbot routing
router.get('/crm-data', superAdmin, async (req, res) => {
    try {
        const config = await SystemConfig.getConfig();
        const linkedAdminUserId = config?.settings?.linkedAdminUserId;

        if (!linkedAdminUserId) {
            return res.json({ linkedUserId: null, teamMembers: [], templates: [], crmTags: [] });
        }

        const User = require('../models/User');
        const Template = require('../models/Template');
        const Contact = require('../models/Contact');
        const Group = require('../models/Group');
        const Label = require('../models/Label');
        const { Op } = require('sequelize');

        // Fetch team members
        const teamMembers = await User.findAll({
            where: {
                [Op.or]: [
                    { parentUserId: linkedAdminUserId },
                    { id: linkedAdminUserId }
                ]
            },
            attributes: ['id', 'name', 'email', 'teamRole']
        });

        // Attach online status
        const { isUserOnline } = require('../socket');
        const teamWithStatus = teamMembers.map(m => {
            const obj = m.toJSON();
            try { obj.isOnline = isUserOnline(obj.id); } catch { obj.isOnline = false; }
            return obj;
        });

        // Fetch templates
        const templates = await Template.findAll({
            where: { userId: linkedAdminUserId },
            order: [['createdAt', 'DESC']]
        });

        // Fetch unique tags from Label model
        const crmTagsModels = await Label.findAll({
            where: { userId: linkedAdminUserId },
            attributes: ['name'],
            order: [['name', 'ASC']]
        });
        const uniqueTags = crmTagsModels.map(t => t.name);

        const crmGroups = await Group.findAll({
            where: { userId: linkedAdminUserId },
            attributes: ['id', 'name', 'color'],
            order: [['name', 'ASC']]
        });

        res.json({
            linkedUserId: linkedAdminUserId,
            teamMembers: teamWithStatus,
            templates: templates,
            crmTags: uniqueTags,
            crmGroups: crmGroups
        });
    } catch (err) {
        console.error('CRM Data Fetch Error:', err);
        res.status(500).json({ error: 'Server Error' });
    }
});

// @route   GET /api/system/logs/files
// @desc    Saved log files (live, one per day for 7 days, crash log), newest first
router.get('/logs/files', superAdmin, (req, res) => {
    try {
        res.json({ files: logFiles.listLogFiles() });
    } catch (err) {
        console.error('Log files list error:', err.message);
        res.status(500).json({ error: 'Could not list log files' });
    }
});

// @route   GET /api/system/logs/file?name=&level=all|warn|error&q=&lines=
// @desc    Last matching lines of one log file (read-only)
router.get('/logs/file', superAdmin, (req, res) => {
    try {
        const { name, level, q, lines } = req.query;
        if (!logFiles.isValidName(name)) return res.status(400).json({ error: 'Unknown log file' });
        const out = logFiles.readLogFile(name, { level, q, lines });
        if (!out) return res.status(404).json({ error: 'Log file not found' });
        res.json(out);
    } catch (err) {
        console.error('Log file read error:', err.message);
        res.status(500).json({ error: 'Could not read log file' });
    }
});

// @route   GET /api/system/logs/download?name=
// @desc    Download one whole log file
router.get('/logs/download', superAdmin, (req, res) => {
    const full = logFiles.resolveLogFile(req.query.name);
    if (!full) return res.status(404).json({ error: 'Log file not found' });
    res.download(full, req.query.name);
});

// @route   GET /api/system/diagnostics
// @desc    Get system health, queue stats, and logs
router.get('/diagnostics', superAdmin, async (req, res) => {
    try {
        // 1. Queue Stats
        const pendingCount = await Message.count({ where: { status: 'pending' } });
        const failedCount = await Message.count({ where: { status: 'failed' } });

        // 2. Database Health
        let dbStatus = 'disconnected';
        try {
            await sequelize.authenticate();
            dbStatus = 'connected';
        } catch (e) {
            dbStatus = 'error';
        }

        // 3. Logs (Read last X lines of server log if exists)
        let logs = 'No log file found.';
        const logLinesCount = parseInt(req.query.lines) || 50;
        const logPath = path.join(require('../utils/logFiles').getLogsDir(), 'server.log');
        if (fs.existsSync(logPath)) {
            const data = fs.readFileSync(logPath, 'utf8');
            const lines = data.split('\n');
            logs = lines.slice(-logLinesCount).join('\n');
        } else {
            // Fallback attempt to read from a generic log file
            try {
                // If you are forcing logs to a file in index.js, read it here.
                // For now, return a placeholder or check "server.log"
                logs = "[System] Log file not configured in standard path.";
            } catch (e) { }
        }

        res.json({
            queue: {
                pending: pendingCount,
                failed: failedCount
            },
            health: {
                database: dbStatus,
                // Latest results from the health monitor (services/health); 'unknown' until first checked
                whatsappApi: require('../services/health/monitor').getResult('whatsapp')?.status || 'unknown',
                smtp: require('../services/health/monitor').getResult('smtp')?.status || 'unknown',
                overall: require('../services/health/monitor').getStatus(),
            },
            logs: logs,
            uptime: process.uptime()
        });
    } catch (err) {
        console.error(err);
        res.status(500).send('Server Error');
    }
});

// @route   POST /api/system/actions/:action
// @desc    Trigger specific system actions
router.post('/actions/:action', superAdmin, async (req, res) => {
    const { action } = req.params;

    try {
        switch (action) {
            case 'link-crm': {
                const { userId } = req.body;
                if (!userId) return res.status(400).json({ error: 'User ID is required' });

                const User = require('../models/User');
                const Plan = require('../models/Plan');
                const targetUser = await User.findByPk(userId);
                
                if (!targetUser) return res.status(404).json({ error: 'User not found' });

                // Ensure a System CRM plan exists. Resolve the internal plan by its
                // flag (rename-safe, H6), falling back to the legacy name for old rows.
                let crmPlan = await Plan.findOne({ where: { isInternal: true } })
                    || await Plan.findOne({ where: { name: 'System CRM' } });
                if (!crmPlan) {
                    crmPlan = await Plan.create({
                        name: 'System CRM',
                        description: 'Unlimited Internal Plan for App Communications',
                        price: 0,
                        messageLimit: 999999999,
                        contactLimit: 999999999,
                        templateLimit: 999,
                        teamMemberLimit: 999,
                        features: ['Unlimited'],
                        isPublic: false, // internal plan — never listed or sold
                        isInternal: true // marks it internal regardless of the name
                    });
                }

                // Upgrade User — write the canonical current name + id (dual-write hook also sets planId)
                targetUser.plan = crmPlan.name;
                targetUser.planId = crmPlan.id;
                targetUser.aiTokenBalance = 999999999;
                targetUser.isAdmin = false; // Ensure they are a STANDARD user so they can access the normal dashboard
                await targetUser.save();

                // Link to config
                const config = await SystemConfig.getConfig();
                if (!config.settings) config.settings = {};
                config.settings.linkedAdminUserId = targetUser.id;
                // Important: Need to flag Sequelize that JSON changed
                config.changed('settings', true); 
                await config.save();

                return res.json({ success: true, message: `Successfully linked ${targetUser.email} as the Official Communications Account.` });
            }

            case 'create-crm': {
                const { name, email, phone, password } = req.body;
                if (!name || !email || !phone || !password) return res.status(400).json({ error: 'All fields are required' });

                const User = require('../models/User');
                const Plan = require('../models/Plan');
                const bcrypt = require('bcryptjs');

                // A deleted account's email can be used again: the old record lets go of it
                await require('../services/AccountDeletion').releaseDeletedIdentity({ email, phones: [phone] });
                let existing = await User.findOne({ where: { email } });
                if (existing) return res.status(400).json({ error: 'User with this email already exists.' });

                // Ensure a System CRM plan exists. Resolve the internal plan by its
                // flag (rename-safe, H6), falling back to the legacy name for old rows.
                let crmPlan = await Plan.findOne({ where: { isInternal: true } })
                    || await Plan.findOne({ where: { name: 'System CRM' } });
                if (!crmPlan) {
                    crmPlan = await Plan.create({
                        name: 'System CRM',
                        description: 'Unlimited Internal Plan for App Communications',
                        price: 0,
                        messageLimit: 999999999,
                        contactLimit: 999999999,
                        templateLimit: 999,
                        teamMemberLimit: 999,
                        features: ['Unlimited'],
                        isPublic: false, // internal plan — never listed or sold
                        isInternal: true // marks it internal regardless of the name
                    });
                }

                const salt = await bcrypt.genSalt(10);
                const hashedPassword = await bcrypt.hash(password, salt);

                const newUser = await User.create({
                    name,
                    email,
                    phone,
                    password: hashedPassword,
                    plan: crmPlan.name,
                    planId: crmPlan.id,
                    aiTokenBalance: 999999999,
                    isAdmin: false // Ensure they are a STANDARD user
                });

                // Link to config
                const config = await SystemConfig.getConfig();
                if (!config.settings) config.settings = {};
                config.settings.linkedAdminUserId = newUser.id;
                config.changed('settings', true); 
                await config.save();

                return res.json({ success: true, message: `Successfully created and linked new Communications Account.` });
            }

            case 'sync-crm-contacts': {
                const config = await SystemConfig.getConfig();
                const linkedAdminId = config.settings?.linkedAdminUserId;
                if (!linkedAdminId) return res.status(400).json({ error: 'No CRM account linked.' });

                const User = require('../models/User');
                const Contact = require('../models/Contact');

                const allUsers = await User.findAll({
                    where: { id: { [require('sequelize').Op.ne]: linkedAdminId } }
                });

                let syncedCount = 0;
                for (let u of allUsers) {
                    if (!u.phone) continue; // Skip if no phone
                    
                    const [, created] = await findOrCreateRow(Contact, {
                        where: { userId: linkedAdminId, phone: u.phone },
                        defaults: {
                            userId: linkedAdminId,
                            name: u.name,
                            phone: u.phone,
                            email: u.email,
                            tags: ['App User', `Plan: ${u.plan}`]
                        }
                    });
                    if (created) syncedCount++;
                }

                return res.json({ success: true, message: `Successfully synced ${syncedCount} new contacts to the CRM.` });
            }

            case 'purge-cache':
                const cacheManager = require('../utils/cacheManager');
                const cleared = cacheManager.purgeAll();
                console.log('System Action: Cache Purged');
                return res.json({ success: true, message: `All server caches cleared (${cleared.length} caches: ${cleared.join(', ')}).` });

            case 'kill-sessions':
                const config = await SystemConfig.getConfig();
                config.lastSessionKill = new Date();
                await config.save();
                console.log('System Action: All Sessions Killed');
                return res.json({ success: true, message: 'All active user sessions have been terminated. Users will be logged out on next request.' });

            case 'test-smtp':
                // Fetch Settings
                const Settings = require('../models/Settings');
                const settings = await Settings.findOne({ where: { userId: req.user.id } }); // Assuming global admin settings? 
                // Wait, System SMTP should be global. But our Settings model is per-user usually? 
                // If SAAS, maybe we test the ADMIN's SMTP.
                // Or checking a global system setting?
                // Let's assume we use the requesting admin's configured SMTP for the test.

                if (!settings || !settings.smtpConfig || !settings.smtpConfig.host) {
                    return res.status(400).json({ msg: 'SMTP Config not found in your settings.' });
                }

                const nodemailer = require('nodemailer');
                const transporter = nodemailer.createTransport({
                    host: settings.smtpConfig.host,
                    port: settings.smtpConfig.port,
                    secure: settings.smtpConfig.secure,
                    auth: {
                        user: settings.smtpConfig.user,
                        pass: settings.smtpConfig.pass
                    }
                });

                await transporter.sendMail({
                    from: `"${settings.smtpConfig.fromName}" <${settings.smtpConfig.fromEmail}>`,
                    to: req.user.email, // Send to self
                    subject: 'System Control: SMTP Test',
                    text: 'This is a test email from your System Control Center. SMTP is working correctly! 🚀'
                });

                return res.json({ success: true, message: `Test email sent to ${req.user.email}. Check your inbox!` });

            case 'test-whatsapp':
                // Test WhatsApp API connection
                const SettingsModel = require('../models/Settings');
                const whatsappSettings = await require('../services/outbound/credentials').resolveSendSettings(req.user.id); // WhatsappAccounts (Phase 5a.2)

                if (!whatsappSettings || !whatsappSettings.metaPhoneNumberId || !whatsappSettings.metaAccessToken) {
                    return res.status(400).json({ msg: 'WhatsApp API credentials not configured. Configure them in Settings > WhatsApp Gateway.' });
                }

                // Verify credentials by fetching phone number info
                const response = await fetch(`${GRAPH_URL}/${whatsappSettings.metaPhoneNumberId}`, {
                    method: 'GET',
                    headers: {
                        'Authorization': `Bearer ${whatsappSettings.metaAccessToken}`
                    }
                });

                const data = await response.json();

                if (response.ok) {
                    return res.json({
                        success: true,
                        message: `WhatsApp API connection successful! Phone: ${data.display_phone_number || 'Connected'}`
                    });
                } else {
                    return res.status(400).json({
                        msg: 'WhatsApp API test failed: ' + (data.error?.message || 'Unknown error'),
                        details: data.error
                    });
                }

            case 'test-s3':
                const sysConfig = await SystemConfig.getConfig();
                const s3Conf = sysConfig?.settings?.storage?.s3;
                if (!s3Conf || !s3Conf.accessKeyId || !s3Conf.secretAccessKey || !s3Conf.bucket) {
                    return res.status(400).json({ msg: 'S3 Credentials not fully configured in your global settings.' });
                }

                try {
                    const { S3Client, ListObjectsV2Command } = require('@aws-sdk/client-s3');
                    const endpoint = s3Conf.endpoint ? (s3Conf.endpoint.startsWith('http') ? s3Conf.endpoint : `https://${s3Conf.endpoint}`) : undefined;
                    
                    const client = new S3Client({
                        region: s3Conf.region || 'us-east-1',
                        credentials: {
                            accessKeyId: s3Conf.accessKeyId,
                            secretAccessKey: s3Conf.secretAccessKey,
                        },
                        endpoint: endpoint,
                        forcePathStyle: !!endpoint
                    });

                    // We just do a test list on the bucket, limit to 1
                    const command = new ListObjectsV2Command({
                        Bucket: s3Conf.bucket,
                        MaxKeys: 1
                    });

                    await client.send(command);

                    return res.json({ success: true, message: 'Successfully connected to S3 Bucket!' });
                } catch (s3Err) {
                    console.error("Test S3 Error:", s3Err);
                    return res.status(400).json({ msg: 'Failed to connect to S3: ' + s3Err.message });
                }

            case 'test-r2':
                const r2SysConfig = await SystemConfig.getConfig();
                const r2Conf = r2SysConfig?.settings?.storage?.r2;
                if (!r2Conf || !r2Conf.accountId || !r2Conf.accessKeyId || !r2Conf.secretAccessKey || !r2Conf.bucket) {
                    return res.status(400).json({ msg: 'Cloudflare R2 credentials not fully configured in your global settings.' });
                }

                try {
                    const { S3Client: R2S3Client, ListObjectsV2Command: R2ListCmd } = require('@aws-sdk/client-s3');
                    const r2Endpoint = `https://${r2Conf.accountId}.r2.cloudflarestorage.com`;

                    const r2Client = new R2S3Client({
                        region: 'auto',
                        credentials: {
                            accessKeyId: r2Conf.accessKeyId,
                            secretAccessKey: r2Conf.secretAccessKey,
                        },
                        endpoint: r2Endpoint,
                        forcePathStyle: true
                    });

                    const r2Command = new R2ListCmd({
                        Bucket: r2Conf.bucket,
                        MaxKeys: 1
                    });

                    await r2Client.send(r2Command);

                    return res.json({ success: true, message: 'Successfully connected to Cloudflare R2 Bucket!' });
                } catch (r2Err) {
                    console.error("Test R2 Error:", r2Err);
                    return res.status(400).json({ msg: 'Failed to connect to R2: ' + r2Err.message });
                }

            case 'generate-admin-templates-batch': {
                const { events } = req.body;
                if (!events || !Array.isArray(events) || events.length === 0) {
                    return res.status(400).json({ error: 'Missing events array' });
                }

                const config = await SystemConfig.getConfig();
                
                // --- Pre-flight validation to save AI tokens ---
                const linkedAdminId = config?.settings?.linkedAdminUserId;
                if (!linkedAdminId) {
                    return res.status(400).json({ error: 'No linked CRM account configured. Please configure your WhatsApp Settings first.' });
                }

                const SettingsM = require('../models/Settings');
                const linkedSettings = await require('../services/outbound/credentials').resolveSendSettings(linkedAdminId); // WhatsappAccounts (Phase 5a.2)
                if (!linkedSettings || !linkedSettings.metaAccessToken || !linkedSettings.metaBusinessAccountId) {
                    return res.status(400).json({ error: 'The linked CRM account does not have valid Meta WhatsApp credentials. Please connect your Meta account first to avoid wasting AI tokens.' });
                }
                // ------------------------------------------------
                
                const { runAi } = require('../utils/aiRunner');

                // Build a structured prompt to ask for a JSON array of templates
                let eventListStr = '';
                events.forEach((evt, index) => {
                    const varCount = evt.vars.length;
                    const varList = varCount > 0
                        ? evt.vars.map((v, i) => `{{${i + 1}}} = ${evt.varDesc[i]}`).join(', ')
                        : 'None';
                    const expectedVarNums = varCount > 0
                        ? evt.vars.map((_, i) => `{{${i + 1}}}`).join(', ')
                        : 'zero variables';

                    eventListStr += `\n[Event ID: ${evt.key}]\n` +
                                    `Description: ${evt.desc}\n` +
                                    `Variables (${varCount} total): ${varList}\n` +
                                    `Required format: Must use EXACTLY these variables: ${expectedVarNums}\n`;
                });

                const prompt = 
                    `You are writing WhatsApp Business API message template bodies for a SaaS platform called OneDash.\n` +
                    `OneDash is a WhatsApp marketing, CRM, and store automation tool used by businesses.\n` +
                    `You need to generate templates for ${events.length} different admin notification events.\n\n` +
                    `Here is the list of events and their required variables:\n` +
                    `${eventListStr}\n\n` +
                    `HARD CONSTRAINTS for EVERY template:\n` +
                    `1. Use EXACTLY the variable placeholders requested (e.g. {{1}}, {{2}}). Do not add extras, do not skip any.\n` +
                    `2. Output ONLY the raw message body text for each event. No markdown, no buttons, no explanations.\n` +
                    `3. Start each template with one relevant emoji.\n` +
                    `4. Write in a professional, concise tone. Max 200 characters per template.\n` +
                    `5. Never start or end a body with a variable, and never put two variables side by side (Meta rejects these).\n\n` +
                    `OUTPUT FORMAT:\n` +
                    `You MUST return your response as a valid JSON array of objects. Do NOT wrap it in markdown code blocks like \`\`\`json. Return ONLY the raw JSON array. Example format:\n` +
                    `[\n` +
                    `  { "eventKey": "order_new", "body": "🛍️ New order received from {{1}} for {{2}}!" },\n` +
                    `  { "eventKey": "user_signup", "body": "👤 New user signup: {{1}} has joined." }\n` +
                    `]\n\n` +
                    `Generate the JSON array for all ${events.length} events now:`;

                let aiText = '';
                let parsedTemplates = [];
                let attempts = 0;
                const maxAttempts = 3;

                while (attempts < maxAttempts) {
                    attempts++;
                    try {
                        const result = await runAi(config, null, prompt, { temperature: 0.2, maxOutputTokens: 4096 }, {
                            thinking: 'low', label: 'admin_templates_batch',
                            jsonSchema: { type: 'array', items: { type: 'object', properties: { eventKey: { type: 'string' }, body: { type: 'string' } }, required: ['eventKey', 'body'] } },
                        });
                        aiText = result.text.trim();
                        
                        // Clean up potential markdown formatting if AI still added it
                        if (aiText.startsWith('```json')) aiText = aiText.substring(7);
                        if (aiText.startsWith('```')) aiText = aiText.substring(3);
                        if (aiText.endsWith('```')) aiText = aiText.substring(0, aiText.length - 3);
                        aiText = aiText.trim();

                        parsedTemplates = JSON.parse(aiText);

                        if (!Array.isArray(parsedTemplates)) {
                            throw new Error("AI did not return an array.");
                        }

                        // Validate that all requested events are present and have the correct variable counts
                        let allValid = true;
                        for (const evt of events) {
                            const generated = parsedTemplates.find(t => t.eventKey === evt.key);
                            if (!generated || !generated.body) {
                                console.warn(`[BatchTemplate] Missing template for ${evt.key}`);
                                allValid = false;
                                break;
                            }
                            
                            const foundVars = new Set((generated.body.match(/\{\{\d+\}\}/g) || []));
                            if (foundVars.size !== evt.vars.length) {
                                console.warn(`[BatchTemplate] Variable mismatch for ${evt.key}. Expected ${evt.vars.length}, got ${foundVars.size}`);
                                allValid = false;
                                break;
                            }
                        }

                        if (allValid) {
                            break; // Success!
                        } else {
                            console.warn(`[BatchTemplate] Attempt ${attempts}/${maxAttempts}: Validation failed. Retrying...`);
                        }

                    } catch (parseErr) {
                        console.warn(`[BatchTemplate] Attempt ${attempts}/${maxAttempts}: JSON parsing failed or AI returned invalid format. Retrying...`, parseErr.message);
                    }

                    if (attempts === maxAttempts) {
                        return res.status(422).json({
                            error: `AI could not generate a valid batch of templates after ${maxAttempts} attempts. Please try again or create them manually.`
                        });
                    }
                }

                console.log(`[BatchTemplate] OK — generated ${parsedTemplates.length} templates in ${attempts} attempts`);
                return res.json({ success: true, templates: parsedTemplates });
            }

            case 'generate-admin-template-text': {
                const { eventDescription, variables, variableDesc } = req.body;
                if (!eventDescription || !variables) {
                    return res.status(400).json({ error: 'Missing event details' });
                }
                
                const config = await SystemConfig.getConfig();
                
                // --- Pre-flight validation to save AI tokens ---
                const linkedAdminId = config?.settings?.linkedAdminUserId;
                if (!linkedAdminId) {
                    return res.status(400).json({ error: 'No linked CRM account configured. Please configure your WhatsApp Settings first.' });
                }

                const SettingsM = require('../models/Settings');
                const linkedSettings = await require('../services/outbound/credentials').resolveSendSettings(linkedAdminId); // WhatsappAccounts (Phase 5a.2)
                if (!linkedSettings || !linkedSettings.metaAccessToken || !linkedSettings.metaBusinessAccountId) {
                    return res.status(400).json({ error: 'The linked CRM account does not have valid Meta WhatsApp credentials. Please connect your Meta account first to avoid wasting AI tokens.' });
                }
                // ------------------------------------------------
                
                const { runAi } = require('../utils/aiRunner');

                const varCount = variables.length;
                const varList = varCount > 0
                    ? variables.map((v, i) => `  - {{${i + 1}}} represents: ${variableDesc[i]} (e.g. "${v}")`).join('\n')
                    : '  NONE — this template must have zero variables.';

                const expectedVarNums = varCount > 0
                    ? variables.map((_, i) => `{{${i + 1}}}`).join(', ')
                    : 'none';

                // Rich, contextual prompt with example to anchor the AI
                const prompt =
                    `You are writing a WhatsApp Business API message template body for a SaaS platform called OneDash.\n` +
                    `OneDash is a WhatsApp marketing, CRM, and store automation tool used by businesses.\n` +
                    `This specific template is an admin notification sent to the platform's super-admin.\n\n` +
                    `EVENT THIS TEMPLATE IS FOR: "${eventDescription}"\n\n` +
                    `VARIABLES (${varCount} total — use ALL of them, in order, EXACTLY ONCE each):\n${varList}\n\n` +
                    `HARD CONSTRAINTS — any violation will cause Meta to reject the template:\n` +
                    `1. Use EXACTLY ${varCount} variable placeholder(s): ${varCount > 0 ? expectedVarNums : 'zero variables'}.\n` +
                    `2. Use them in order — {{1}} before {{2}} before {{3}}, etc. Each used exactly once.\n` +
                    `3. Do NOT add extra variables beyond what is listed. Do NOT skip any listed variable.\n` +
                    `4. Output ONLY the raw message body text. No explanation, no quotes, no markdown, no buttons.\n` +
                    `5. Start with one relevant emoji.\n` +
                    `6. Write in a professional, concise tone relevant to the event. Max 200 characters.\n` +
                    `7. Never start or end the body with a variable, and never put two variables side by side.\n\n` +
                    `GOOD EXAMPLE (event: "user signs up", variables: {{1}}=name, {{2}}=plan):\n` +
                    `👤 New signup: {{1}} has registered and selected the {{2}} plan.\n\n` +
                    `BAD EXAMPLE (wrong — invented extra variable {{3}} not in the list):\n` +
                    `👤 New signup: {{1}} chose {{2}} plan on {{3}}.\n\n` +
                    `Write the template body for the event "${eventDescription}" now:`;

                // Helper: count distinct {{n}} variable placeholders in generated text
                const countVars = (text) => {
                    const found = new Set((text.match(/\{\{\d+\}\}/g) || []));
                    return found.size;
                };

                let aiText = '';
                let aiModelUsed = '';
                let attempts = 0;
                const maxAttempts = 3;

                while (attempts < maxAttempts) {
                    attempts++;
                    const result = await runAi(config, null, prompt, { temperature: 0.1, maxOutputTokens: 1024 }, { thinking: 'minimal', label: 'admin_template' });
                    aiText = result.text.trim();
                    aiModelUsed = result.modelUsed;

                    const foundCount = countVars(aiText);
                    if (foundCount === varCount) {
                        // Variable count matches exactly — accept
                        break;
                    }

                    console.warn(`[GenerateTemplate] Attempt ${attempts}/${maxAttempts}: Variable mismatch — required ${varCount}, found ${foundCount} in: "${aiText}". Retrying...`);

                    if (attempts === maxAttempts) {
                        return res.status(422).json({
                            error: `AI could not generate a valid template after ${maxAttempts} attempts. It produced ${foundCount} variable(s) but exactly ${varCount} (${expectedVarNums}) are required. Please try again.`
                        });
                    }
                }

                console.log(`[GenerateTemplate] OK — model: ${aiModelUsed} | event: "${eventDescription}" | vars: ${varCount} | attempts: ${attempts}`);
                
                return res.json({ success: true, text: aiText });
            }

            case 'submit-admin-template': {
                const { eventKey, name, body, variables } = req.body;
                if (!eventKey || !name || !body) {
                    return res.status(400).json({ error: 'Missing template details' });
                }

                const config = await SystemConfig.getConfig();
                const linkedAdminId = config?.settings?.linkedAdminUserId;
                if (!linkedAdminId) {
                    return res.status(400).json({ error: 'No linked CRM account configured.' });
                }

                const SettingsM = require('../models/Settings');
                const Template = require('../models/Template');
                const linkedSettings = await require('../services/outbound/credentials').resolveSendSettings(linkedAdminId); // WhatsappAccounts (Phase 5a.2)
                if (!linkedSettings || !linkedSettings.metaPhoneNumberId || !linkedSettings.metaAccessToken) {
                    return res.status(400).json({ error: 'Linked CRM account does not have WhatsApp credentials configured.' });
                }

                let metaTemplateId = null;
                const token = linkedSettings.metaAccessToken.replace(/[^\x20-\x7E]/g, '').trim();
                const wabaId = linkedSettings.metaBusinessAccountId;
                
                if (wabaId) {
                    const exampleParams = variables.map((v, i) => `Example_${i+1}`);
                    try {
                        const axios = require('axios');
                        const metaRes = await axios.post(
                            `${GRAPH_URL}/${wabaId}/message_templates`,
                            {
                                name: name,
                                language: 'en',
                                category: 'UTILITY',
                                components: [
                                    {
                                        type: 'BODY',
                                        text: body,
                                        example: variables.length > 0 ? { body_text: [exampleParams] } : undefined
                                    }
                                ]
                            },
                            {
                                headers: {
                                    'Authorization': `Bearer ${token}`,
                                    'Content-Type': 'application/json'
                                }
                            }
                        );
                        if (metaRes.data?.id) {
                            metaTemplateId = metaRes.data.id;
                        } else {
                            return res.status(400).json({ error: 'Meta did not return a template ID.' });
                        }
                    } catch (metaErr) {
                        const errMsg = metaErr.response?.data?.error?.message || metaErr.message;
                        console.warn(`[SubmitAdminTemplate] Meta submission failed for ${name}:`, errMsg);
                        return res.status(400).json({ error: `Meta API Error: ${errMsg}` });
                    }
                }

                // Save to local DB
                await Template.create({
                    userId: linkedAdminId,
                    name: name,
                    content: body,
                    category: 'UTILITY',
                    language: 'en',
                    status: 'PENDING',
                    metaTemplateId: metaTemplateId
                });

                // Update config
                const updatedEvents = { ...(config.settings?.adminNotificationEvents || {}) };
                updatedEvents[eventKey] = {
                    ...(updatedEvents[eventKey] || {}),
                    templateName: name,
                    enabled: updatedEvents[eventKey]?.enabled ?? true
                };
                config.settings = { ...config.settings, adminNotificationEvents: updatedEvents };
                config.changed('settings', true);
                await config.save();

                return res.json({ success: true, metaTemplateId });
            }

            case 'delete-admin-template': {
                const { name } = req.body;
                if (!name) return res.status(400).json({ error: 'Missing template name' });

                const config = await SystemConfig.getConfig();
                const linkedAdminId = config?.settings?.linkedAdminUserId;
                if (!linkedAdminId) return res.status(400).json({ error: 'No linked CRM account configured.' });

                const SettingsM = require('../models/Settings');
                const Template = require('../models/Template');
                
                // First try to delete from Meta
                const linkedSettings = await require('../services/outbound/credentials').resolveSendSettings(linkedAdminId); // WhatsappAccounts (Phase 5a.2)
                if (linkedSettings && linkedSettings.metaAccessToken && linkedSettings.metaBusinessAccountId) {
                    const token = linkedSettings.metaAccessToken.replace(/[^\x20-\x7E]/g, '').trim();
                    const wabaId = linkedSettings.metaBusinessAccountId;
                    try {
                        const axios = require('axios');
                        await axios.delete(
                            `${GRAPH_URL}/${wabaId}/message_templates?name=${name}`,
                            { headers: { 'Authorization': `Bearer ${token}` } }
                        );
                    } catch (metaErr) {
                        console.warn(`[DeleteAdminTemplate] Meta deletion failed for ${name} (may not exist):`, metaErr.response?.data?.error?.message || metaErr.message);
                    }
                }

                // Then delete from local database
                await Template.destroy({ where: { userId: linkedAdminId, name: name } });

                return res.json({ success: true, message: 'Template deleted successfully' });
            }

            case 'submit-admin-templates-batch': {
                const { templates: batchTemplates } = req.body;
                if (!batchTemplates || !Array.isArray(batchTemplates) || batchTemplates.length === 0) {
                    return res.status(400).json({ error: 'Missing templates array' });
                }

                const config = await SystemConfig.getConfig();
                const linkedAdminId = config?.settings?.linkedAdminUserId;
                if (!linkedAdminId) {
                    return res.status(400).json({ error: 'No linked CRM account configured.' });
                }

                const SettingsM = require('../models/Settings');
                const Template = require('../models/Template');
                const linkedSettings = await require('../services/outbound/credentials').resolveSendSettings(linkedAdminId); // WhatsappAccounts (Phase 5a.2)
                if (!linkedSettings || !linkedSettings.metaPhoneNumberId || !linkedSettings.metaAccessToken) {
                    return res.status(400).json({ error: 'Linked CRM account does not have WhatsApp credentials configured.' });
                }

                const token = linkedSettings.metaAccessToken.replace(/[^\x20-\x7E]/g, '').trim();
                const wabaId = linkedSettings.metaBusinessAccountId;

                const results = [];

                for (let i = 0; i < batchTemplates.length; i++) {
                    const tpl = batchTemplates[i];
                    const { eventKey, name, body, variables } = tpl;

                    if (!eventKey || !name || !body) {
                        results.push({ eventKey, name, success: false, error: 'Missing required fields' });
                        continue;
                    }

                    let metaTemplateId = null;

                    if (wabaId) {
                        // Count actual {{n}} placeholders in the AI-generated body
                        // CRITICAL: Use this count for example, NOT variables.length
                        // The AI may produce a body with different var count than declared
                        const bodyVarMatches = [...new Set((body.match(/\{\{\d+\}\}/g) || []))]
                            .sort();
                        const bodyVarCount = bodyVarMatches.length;
                        const exampleParams = bodyVarCount > 0
                            ? bodyVarMatches.map((_, idx) => `Example_${idx + 1}`)
                            : [];

                        // Sanitize body: remove/replace non-ASCII chars Meta rejects
                        const sanitizedBody = body
                            .replace(/[\u200B-\u200D\uFEFF]/g, '')  // zero-width chars
                            .replace(/[\u2018\u2019]/g, "'")          // curly single quotes → straight
                            .replace(/[\u201C\u201D]/g, '"')          // curly double quotes → straight
                            .replace(/[\u2014\u2015]/g, ' - ')        // em dash / horizontal bar → spaced hyphen
                            .replace(/\u2013/g, '-')                  // en dash → regular hyphen
                            .replace(/\u2026/g, '...')                // ellipsis char → three dots
                            .replace(/[\u00A0]/g, ' ')                // non-breaking space → regular space
                            .trim();

                        try {
                            const axiosLib = require('axios');
                            const metaPayload = {
                                name: name,
                                language: 'en',
                                category: 'UTILITY',
                                components: [
                                    {
                                        type: 'BODY',
                                        text: sanitizedBody,
                                        ...(bodyVarCount > 0 ? { example: { body_text: [exampleParams] } } : {})
                                    }
                                ]
                            };
                            console.log(`[BatchSubmit] Sending to Meta (${i+1}/${batchTemplates.length}): ${name} | vars=${bodyVarCount} | body="${sanitizedBody.substring(0,80)}..."`);
                            const metaRes = await axiosLib.post(
                                `${GRAPH_URL}/${wabaId}/message_templates`,
                                metaPayload,
                                {
                                    headers: {
                                        'Authorization': `Bearer ${token}`,
                                        'Content-Type': 'application/json'
                                    }
                                }
                            );
                            if (metaRes.data?.id) {
                                metaTemplateId = String(metaRes.data.id);
                            } else {
                                results.push({ eventKey, name, success: false, error: 'Meta did not return a template ID.' });
                                continue;
                            }
                        } catch (metaErr) {
                            const metaErrData = metaErr.response?.data?.error || {};
                            const errMsg = metaErrData.message || metaErr.message;
                            const errCode = metaErrData.code;
                            const errDetails = metaErrData.error_data?.messaging_product_items?.[0]?.rejected_reason
                                || metaErrData.error_user_msg
                                || '';
                            console.warn(`[BatchSubmit] Meta rejected ${name} (${errCode}): ${errMsg}${errDetails ? ' | ' + errDetails : ''}`);
                            results.push({ eventKey, name, success: false, error: `Meta (${errCode}): ${errMsg}`, details: errDetails });
                            // Throttle: even on error, wait before next request
                            if (i < batchTemplates.length - 1) {
                                await new Promise(r => setTimeout(r, 3000));
                            }
                            continue;
                        }
                    }

                    // Save to local DB
                    try {
                        // Check if template already exists (avoid duplicate DB rows)
                        const existing = await Template.findOne({ where: { userId: linkedAdminId, name: name } });
                        if (existing) {
                            existing.content = body;
                            existing.status = 'PENDING';
                            existing.metaTemplateId = metaTemplateId;
                            await existing.save();
                        } else {
                            await Template.create({
                                userId: linkedAdminId,
                                name: name,
                                content: body,
                                category: 'UTILITY',
                                language: 'en',
                                status: 'PENDING',
                                metaTemplateId: metaTemplateId
                            });
                        }
                    } catch (dbErr) {
                        console.error(`[BatchSubmit] DB error for ${name}:`, dbErr.message);
                    }

                    // Update config: mark this event's template name
                    const updatedEvents = { ...(config.settings?.adminNotificationEvents || {}) };
                    updatedEvents[eventKey] = {
                        ...(updatedEvents[eventKey] || {}),
                        templateName: name,
                        enabled: updatedEvents[eventKey]?.enabled ?? true
                    };
                    config.settings = { ...config.settings, adminNotificationEvents: updatedEvents };
                    config.changed('settings', true);
                    await config.save();

                    results.push({ eventKey, name, success: true, metaTemplateId });
                    console.log(`[BatchSubmit] OK (${i + 1}/${batchTemplates.length}): ${name} → ${metaTemplateId}`);

                    // CRITICAL: 3-second throttle between Meta submissions to avoid rate limiting
                    if (i < batchTemplates.length - 1) {
                        await new Promise(r => setTimeout(r, 3000));
                    }
                }

                const successCount = results.filter(r => r.success).length;
                const failCount = results.filter(r => !r.success).length;
                console.log(`[BatchSubmit] Done: ${successCount} succeeded, ${failCount} failed.`);

                return res.json({
                    success: successCount > 0,
                    results,
                    successCount,
                    failCount
                });
            }

            default:
                return res.status(400).json({ msg: 'Invalid action' });
        }
    } catch (err) {
        console.error(err);
        res.status(500).send('Action failed');
    }
});

// (#41) Removed a duplicate GET/PUT /manual-payment-config pair that was defined again here.
// Express uses the FIRST registered handler for each route, so these later duplicates never ran —
// the live definitions are the GET (cached config) and PUT earlier in this file.

module.exports = router;
