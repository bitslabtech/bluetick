const express = require('express');
const { GRAPH_URL } = require('../config/metaGraph');
const router = express.Router();
const axios = require('axios');
const auth = require('../middleware/auth');
const requireFeature = require('../middleware/requireFeature');
const User = require('../models/User');
const { hasMetaConsent, recordMetaConsent, MISSING_MESSAGE } = require('../utils/metaConsent');
const Contact = require('../models/Contact');
const ChatMessage = require('../models/ChatMessage');
const outbound = require('../services/outbound');
const { Sequelize } = require('sequelize');

// Every CTWA endpoint requires a signed-in user AND the owner-controlled Click-to-WhatsApp
// Ads feature toggle (menu_ctwa): connecting/disconnecting the Meta ad account, changing the
// CAPI pixel, and retargeting are all account-level actions. Applied router-wide (after auth)
// so a member without the menu can't reach these by calling the API directly (#3).
router.use(auth);
router.use(requireFeature('menu_ctwa'));

// ─────────────────────────────────────────────────────────────────────────────
// POST /api/ctwa/auth
// Exchanges a short-lived Facebook User Token (from Frontend FB Login SDK)
// for a Long-Lived User Access Token and saves it to the user's account.
// ─────────────────────────────────────────────────────────────────────────────
router.post('/auth', async (req, res) => {
    try {
        const { accessToken } = req.body;
        if (!accessToken) return res.status(400).json({ error: 'Facebook access token is required' });
        if (!hasMetaConsent(req.body)) return res.status(400).json({ error: MISSING_MESSAGE, code: 'META_CONSENT_REQUIRED' });

        const clientId = process.env.FB_CLIENT_ID;
        const clientSecret = process.env.FB_CLIENT_SECRET;

        if (!clientId || !clientSecret) {
            return res.status(500).json({ error: 'Server Meta App credentials not configured (FB_CLIENT_ID / FB_CLIENT_SECRET)' });
        }

        // Exchange short-lived token for a long-lived token (60 days)
        const tokenRes = await axios.get(`${GRAPH_URL}/oauth/access_token`, {
            params: {
                grant_type: 'fb_exchange_token',
                client_id: clientId,
                client_secret: clientSecret,
                fb_exchange_token: accessToken
            }
        });

        const longLivedToken = tokenRes.data.access_token;
        if (!longLivedToken) throw new Error('Failed to exchange for long-lived token');

        // Save to user model
        const user = await User.findByPk(req.user.id);
        user.metaAdsToken = longLivedToken;
        await user.save();

        console.log(`[CTWA] Long-lived token saved for user ${req.user.id}`);
        await recordMetaConsent(req, 'meta_ads');
        res.json({ success: true, message: 'Facebook Ads account connected successfully.' });

    } catch (err) {
        console.error('[CTWA AUTH ERROR]', err?.response?.data || err.message);
        res.status(500).json({
            error: 'Failed to connect Facebook Ads account.',
            details: err?.response?.data?.error?.message || err.message
        });
    }
});


// ─────────────────────────────────────────────────────────────────────────────
// POST /api/ctwa/save-page
// Manually set the Facebook Page ID (fallback when auto-detection fails).
// ─────────────────────────────────────────────────────────────────────────────
router.post('/save-page', async (req, res) => {
    try {
        const { pageId } = req.body;
        if (!pageId || !/^\d+$/.test(pageId.trim())) {
            return res.status(400).json({ error: 'A numeric Facebook Page ID is required.' });
        }
        const user = await User.findByPk(req.user.id);
        user.metaPageId = pageId.trim();
        await user.save();
        console.log(`[CTWA] Page ID manually set to ${pageId} for user ${req.user.id}`);
        res.json({ success: true, pageId: user.metaPageId });
    } catch (err) {
        res.status(500).json({ error: 'Failed to save Page ID.' });
    }
});


// ─────────────────────────────────────────────────────────────────────────────
// GET /api/ctwa/ad-accounts
// Lists all Ad Accounts the connected user owns/has access to.
// User will select which account runs their CTWA campaigns.
// ─────────────────────────────────────────────────────────────────────────────
router.get('/ad-accounts', async (req, res) => {
    try {
        const user = await User.findByPk(req.user.id);
        if (!user.metaAdsToken) {
            return res.status(403).json({ error: 'No Meta Ads account connected. Please connect via Facebook Login first.' });
        }

        const meRes = await axios.get(`${GRAPH_URL}/me/adaccounts`, {
            params: {
                fields: 'id,name,account_status,currency,business',
                access_token: user.metaAdsToken,
                limit: 50
            }
        });

        const accounts = meRes.data?.data || [];

        res.json({
            accounts: accounts.map(acc => ({
                id: acc.id,           // e.g. "act_123456789"
                name: acc.name,
                currency: acc.currency,
                status: acc.account_status === 1 ? 'active' : 'inactive',
                businessName: acc.business?.name || null
            }))
        });

    } catch (err) {
        console.error('[CTWA AD-ACCOUNTS ERROR]', err?.response?.data || err.message);
        res.status(500).json({
            error: 'Failed to fetch Ad Accounts from Meta.',
            details: err?.response?.data?.error?.message || err.message
        });
    }
});


// ─────────────────────────────────────────────────────────────────────────────
// POST /api/ctwa/select-account
// Saves the user's chosen Ad Account ID.
// ─────────────────────────────────────────────────────────────────────────────
router.post('/select-account', async (req, res) => {
    try {
        const { adAccountId } = req.body;
        if (!adAccountId) return res.status(400).json({ error: 'adAccountId is required' });

        const user = await User.findByPk(req.user.id);
        user.metaAdAccountId = adAccountId;
        await user.save();

        res.json({ success: true, message: `Ad account ${adAccountId} selected.` });
    } catch (err) {
        console.error('[CTWA SELECT-ACCOUNT ERROR]', err.message);
        res.status(500).json({ error: 'Failed to save Ad Account selection.' });
    }
});


// ─────────────────────────────────────────────────────────────────────────────
// GET /api/ctwa/status
// Returns the current CTWA connection status for the user dashboard.
// ─────────────────────────────────────────────────────────────────────────────
router.get('/status', async (req, res) => {
    try {
        const user = await User.findByPk(req.user.id);
        const hasMetaToken   = !!user.metaAdsToken;
        const hasAdAccount   = !!user.metaAdAccountId;

        // WhatsApp can be configured via two paths:
        // 1. User model fields (set by whatsappAuth.js OAuth flow)
        // 2. Settings model fields (set directly in WhatsApp Settings page)
        const Settings = require('../models/Settings');
        const wa = await require('../services/whatsappAccounts').statusOf(req.user.id, user); // Phase 5a.3
        let hasWhatsApp = !!(wa && (wa.hasAccount || wa.metaPhoneNumberId || wa.signupWabaId || wa.hasToken));
        if (!hasWhatsApp) {
            try {
                const settings = await require('../services/outbound/credentials').resolveSendSettings(req.user.id); // WhatsappAccounts (Phase 5a.2)
                hasWhatsApp = !!(settings?.metaPhoneNumberId && settings?.metaAccessToken);
            } catch (e) {
                // Settings table may not exist — non-fatal
            }
        }
        const hasWabaSetup = !!(wa?.hasToken && wa?.signupWabaId) || hasWhatsApp;

        // ── Check if the Facebook Page is linked to a WhatsApp Business Account ──
        // This is required for CTWA (Click-to-WhatsApp) ads with destination_type='WHATSAPP'
        let hasPageWabaLink = false;
        const pageId = user.metaPageId;

        // Fast-path: if the user already has a WABA ID configured (from WhatsApp setup),
        // we can reasonably assume their page is linked — skip the expensive Page API call.
        if (wa?.signupWabaId) {
            hasPageWabaLink = true;
            console.log(`[CTWA] User has wabaId ${wa.signupWabaId} — assuming Page-WABA link is valid.`);
        } else if (hasMetaToken && pageId) {
            try {
                // Query the page's connected WhatsApp Business Account(s)
                const wabaRes = await axios.get(`${GRAPH_URL}/${pageId}`, {
                    params: {
                        fields: 'whatsapp_business_accounts{id,name}',
                        access_token: user.metaAdsToken
                    },
                    timeout: 8000
                });
                const wabaAccounts = wabaRes.data?.whatsapp_business_accounts?.data || [];
                hasPageWabaLink = wabaAccounts.length > 0;
                if (hasPageWabaLink) {
                    console.log(`[CTWA] Page ${pageId} linked to WABA: ${wabaAccounts.map(w => w.id).join(', ')}`);
                } else {
                    console.log(`[CTWA] Page ${pageId} has NO linked WhatsApp Business Account`);
                }
            } catch (e) {
                const errCode = e.response?.data?.error?.code;
                const errMsg  = e.response?.data?.error?.message || e.message;
                // Error code 100 with "nonexisting field" means the Ads token lacks
                // whatsapp_business_management permission — this is a token scope issue,
                // NOT a confirmation that the page is actually unlinked.
                // Treat as assumed-linked to avoid false warnings to the user.
                if (errCode === 100 || (errMsg && errMsg.toLowerCase().includes('nonexisting field'))) {
                    hasPageWabaLink = true;
                    console.warn(`[CTWA] Page-WABA check returned permission error (code ${errCode}) — assuming linked. Token may lack whatsapp_business_management scope.`);
                } else {
                    console.warn(`[CTWA] Could not verify Page-WABA link: ${errMsg}`);
                }
            }
        }


        // ── Check Payment Method ──
        let hasValidPaymentMethod = false;
        if (hasMetaToken && user.metaAdAccountId) {
            try {
                const accRes = await axios.get(`${GRAPH_URL}/${user.metaAdAccountId}`, {
                    params: {
                        fields: 'funding_source_details',
                        access_token: user.metaAdsToken
                    },
                    timeout: 5000
                });
                if (accRes.data && accRes.data.funding_source_details) {
                    hasValidPaymentMethod = true;
                }
            } catch (e) {
                console.warn(`[CTWA] Could not verify payment method:`, e.response?.data?.error?.message || e.message);
            }
        }

        res.json({
            // Simple boolean for legacy code
            connected: hasMetaToken,
            adAccountId: user.metaAdAccountId || null,
            pageId: user.metaPageId || null,
            // Granular per-checklist-item validations
            checks: {
                hasMetaToken,        // Facebook Login / Meta Ads connected
                hasAdAccount,        // Ad account selected
                hasWhatsApp,         // WhatsApp Business API number set up
                hasWabaSetup,        // Full WhatsApp Business API + WABA configured
                hasPageWabaLink,     // Page linked to WABA (required for CTWA ads)
                hasValidPaymentMethod, // Meta Ad Account has a payment method
            }
        });
    } catch (err) {
        res.status(500).json({ error: 'Failed to fetch CTWA status.' });
    }
});


// ─────────────────────────────────────────────────────────────────────────────
// DELETE /api/ctwa/disconnect
// Revokes the CTWA Ads connection.
// ─────────────────────────────────────────────────────────────────────────────
router.delete('/disconnect', async (req, res) => {
    try {
        const user = await User.findByPk(req.user.id);
        user.metaAdsToken = null;
        user.metaAdAccountId = null;
        user.metaBusinessId = null;
        await user.save();
        res.json({ success: true, message: 'Meta Ads account disconnected.' });
    } catch (err) {
        res.status(500).json({ error: 'Failed to disconnect.' });
    }
});


// ─────────────────────────────────────────────────────────────────────────────
// GET /api/ctwa/dashboard
// The core analytics endpoint. Merges:
//   1. LOCAL DB: Count of CTWA leads (Contacts with ctwaSource) per Ad ID
//   2. META API: Spend, clicks, impressions per Ad ID via Ads Insights API
// Returns a merged analytics table the frontend will render.
// ─────────────────────────────────────────────────────────────────────────────
router.get('/dashboard', async (req, res) => {
    try {
        const userId = req.user.id;
        const user = await User.findByPk(userId);

        if (!user.metaAdsToken || !user.metaAdAccountId) {
            return res.status(403).json({
                error: 'Not configured. Please connect your Facebook Ad Account first.',
                needsSetup: true
            });
        }

        // ── Step 1: Aggregate local CTWA leads from Contacts ──
        const { sequelize } = require('../config/database');
        // QueryTypes.SELECT returns the rows themselves (not [rows, meta]): no destructuring
        const localLeads = await sequelize.query(`
            SELECT 
                "ctwaSource"->>'source_id' AS ad_id,
                "ctwaSource"->>'headline' AS headline,
                "ctwaSource"->>'image_url' AS image_url,
                "ctwaSource"->>'source_url' AS source_url,
                COUNT(*) AS lead_count
            FROM "Contacts"
            WHERE "userId" = :userId
              AND "ctwaSource" IS NOT NULL
              AND "ctwaSource"->>'source_id' IS NOT NULL
            GROUP BY ad_id, headline, image_url, source_url
            ORDER BY lead_count DESC
        `, { replacements: { userId }, type: Sequelize.QueryTypes.SELECT });

        if (!localLeads || localLeads.length === 0) {
            return res.json({ ads: [], totalLeads: 0, totalSpend: 0 });
        }

        const adIds = localLeads.map(l => l.ad_id).filter(Boolean);

        // ── Step 2: Fetch Ad Spend from Meta Ads Insights API ──
        let metaInsights = {};
        try {
            const dateRange = req.query.dateRange || 'last_30d';

            // Build date preset mapping
            const presetMap = {
                'last_7d': 'last_7_days',
                'last_30d': 'last_30_days',
                'last_14d': 'last_14_days',
                'this_month': 'this_month',
                'last_month': 'last_month'
            };
            const datePreset = presetMap[dateRange] || 'last_30_days';

            const insightsRes = await axios.get(
                `${GRAPH_URL}/${user.metaAdAccountId}/insights`,
                {
                    params: {
                        fields: 'ad_id,ad_name,spend,impressions,clicks,actions,cost_per_action_type',
                        level: 'ad',
                        date_preset: datePreset,
                        filtering: JSON.stringify([{
                            field: 'ad.id',
                            operator: 'IN',
                            value: adIds
                        }]),
                        access_token: user.metaAdsToken,
                        limit: 100
                    }
                }
            );

            const insightsData = insightsRes.data?.data || [];
            for (const insight of insightsData) {
                metaInsights[insight.ad_id] = {
                    spend: parseFloat(insight.spend || 0),
                    impressions: parseInt(insight.impressions || 0),
                    clicks: parseInt(insight.clicks || 0),
                    ad_name: insight.ad_name
                };
            }

            console.log(`[CTWA DASHBOARD] Fetched ${insightsData.length} Ad Insights from Meta.`);
        } catch (metaErr) {
            console.error('[CTWA DASHBOARD] Meta Insights fetch failed (non-fatal):', metaErr?.response?.data || metaErr.message);
            // Continue with local data only — don't fail the whole dashboard
        }

        // ── Step 3: Merge local leads + Meta insights ──
        let totalSpend = 0;
        let totalLeads = 0;

        const ads = localLeads.map(lead => {
            const insight = metaInsights[lead.ad_id] || {};
            const leads = parseInt(lead.lead_count);
            const spend = insight.spend || 0;
            const costPerLead = spend > 0 && leads > 0 ? (spend / leads).toFixed(2) : null;

            totalSpend += spend;
            totalLeads += leads;

            return {
                adId: lead.ad_id,
                adName: insight.ad_name || lead.headline || `Ad #${lead.ad_id}`,
                headline: lead.headline,
                imageUrl: lead.image_url,
                sourceUrl: lead.source_url,
                leads,
                spend,
                impressions: insight.impressions || 0,
                clicks: insight.clicks || 0,
                costPerLead: costPerLead ? parseFloat(costPerLead) : null,
                ctr: insight.impressions > 0
                    ? ((insight.clicks / insight.impressions) * 100).toFixed(2)
                    : null
            };
        });

        // ── Step 4: Fetch actual currency from Meta Ad Account ──
        let accountCurrency = 'INR';
        try {
            const accRes = await axios.get(`${GRAPH_URL}/${user.metaAdAccountId}`, {
                params: { fields: 'currency', access_token: user.metaAdsToken }
            });
            if (accRes.data && accRes.data.currency) {
                accountCurrency = accRes.data.currency;
            }
        } catch (e) {
            console.error('[CTWA DASHBOARD] Failed to fetch currency:', e.message);
        }

        res.json({
            ads,
            totalLeads,
            totalSpend: parseFloat(totalSpend.toFixed(2)),
            adAccountId: user.metaAdAccountId,
            currency: accountCurrency
        });

    } catch (err) {
        console.error('[CTWA DASHBOARD ERROR]', err.message);
        res.status(500).json({ error: 'Failed to load CTWA Dashboard data.' });
    }
});

// ─────────────────────────────────────────────────────────────────────────────
// GET /api/ctwa/leads
// Returns all CTWA-originated contacts (leads) with source ad info.
// Supports ?ad_id= filter and ?search= text search on name/phone.
// ─────────────────────────────────────────────────────────────────────────────
router.get('/leads', async (req, res) => {
    try {
        const userId = req.user.id;
        const { ad_id, search, page = 1, limit = 50 } = req.query;
        const offset = (parseInt(page) - 1) * parseInt(limit);

        const { Op } = require('sequelize');
        const where = {
            userId,
            ctwaSource: { [Op.ne]: null }
        };

        // Filter by specific ad
        if (ad_id) {
            where.ctwaSource = {
                ...where.ctwaSource,
                source_id: ad_id
            };
            // Use raw query approach for JSONB filtering
        }

        // Search by name or phone
        if (search) {
            where[Op.or] = [
                { name: { [Op.iLike]: `%${search}%` } },
                { phone: { [Op.iLike]: `%${search}%` } }
            ];
        }

        let queryWhere = `"userId" = :userId AND "ctwaSource" IS NOT NULL`;
        const replacements = { userId, limit: parseInt(limit), offset };

        if (ad_id) {
            queryWhere += ` AND "ctwaSource"->>'source_id' = :ad_id`;
            replacements.ad_id = ad_id;
        }
        if (search) {
            queryWhere += ` AND (name ILIKE :search OR phone ILIKE :search)`;
            replacements.search = `%${search}%`;
        }

        const { sequelize } = require('../config/database');

        // Get total count
        const [[{ count: totalCount }]] = await sequelize.query(
            `SELECT COUNT(*) as count FROM "Contacts" WHERE ${queryWhere}`,
            { replacements }
        );

        // Get paginated leads
        const [leads] = await sequelize.query(`
            SELECT 
                id, name, phone, email, tags, status,
                "ctwaSource",
                "createdAt", "updatedAt"
            FROM "Contacts"
            WHERE ${queryWhere}
            ORDER BY "createdAt" DESC
            LIMIT :limit OFFSET :offset
        `, { replacements });

        // Labels ("Tags") from the link table (plan 5.2 release 2)
        const leadLabels = await require('../services/labelLinks').labelsByOwner('contact', leads.map(l => l.id));

        // Calculate 72-hour window status for each lead
        const now = new Date();
        const enrichedLeads = leads.map(lead => {
            const createdAt = new Date(lead.createdAt);
            const hoursSinceCreation = (now - createdAt) / (1000 * 60 * 60);
            const windowHoursLeft = Math.max(0, 72 - hoursSinceCreation);
            
            return {
                ...lead,
                labels: leadLabels.get(lead.id) || [],
                windowStatus: windowHoursLeft > 0 ? 'active' : 'expired',
                windowHoursLeft: Math.round(windowHoursLeft * 10) / 10,
                adName: lead.ctwaSource?.headline || 'Unknown Ad',
                adId: lead.ctwaSource?.source_id || null,
            };
        });

        res.json({
            leads: enrichedLeads,
            total: parseInt(totalCount),
            page: parseInt(page),
            limit: parseInt(limit),
            totalPages: Math.ceil(parseInt(totalCount) / parseInt(limit))
        });

    } catch (err) {
        console.error('[CTWA LEADS ERROR]', err.message);
        res.status(500).json({ error: 'Failed to fetch CTWA leads.' });
    }
});

// ─────────────────────────────────────────────────────────────────────────────
// POST /api/ctwa/retarget
// Phase 4: Send a template message to all leads from a specific ad.
// ─────────────────────────────────────────────────────────────────────────────
router.post('/retarget', async (req, res) => {
    try {
        const { adId, templateName } = req.body;
        if (!adId || !templateName) {
            return res.status(400).json({ error: 'adId and templateName are required' });
        }

        // These fields never existed on User, so retargeting always said "not configured";
        // use the same credentials as every other feature.
        const waCreds = await require('../services/outbound/credentials').resolveCredentials(req.user.id);
        if (!waCreds) {
            return res.status(403).json({ error: 'WhatsApp not configured' });
        }

        const { sequelize } = require('../config/database');
        const [leads] = await sequelize.query(`
            SELECT phone, name FROM "Contacts"
            WHERE "userId" = :userId
              AND "ctwaSource" IS NOT NULL
              AND "ctwaSource"->>'source_id' = :adId
        `, { replacements: { userId: req.user.id, adId } });

        if (!leads || leads.length === 0) {
            return res.json({ sentCount: 0, message: 'No leads found for this ad' });
        }

        let sentCount = 0;
        let failCount = 0;

        for (const lead of leads) {
            try {
                await outbound.sendOrThrow({
                    ownerId: req.user.id,
                    source: 'ctwa_retarget',
                    actorId: req.user.realId || req.user.id,
                    refs: { refType: 'ad', refId: adId },
                    credentials: waCreds,
                    payload: {
                        to: lead.phone,
                        type: 'template',
                        template: {
                            name: templateName,
                            language: { code: 'en' }
                        }
                    }
                });
                sentCount++;
            } catch (err) {
                failCount++;
                console.error(`[RETARGET] Failed to send to ${lead.phone}:`, err?.response?.data?.error?.message || err.message);
            }

            // Rate limit: 50ms between messages
            await new Promise(r => setTimeout(r, 50));
        }

        console.log(`[RETARGET] Ad ${adId}: Sent ${sentCount}/${leads.length}, Failed: ${failCount}`);
        res.json({ sentCount, failCount, total: leads.length });

    } catch (err) {
        console.error('[RETARGET ERROR]', err.message);
        res.status(500).json({ error: 'Failed to send retarget campaign' });
    }
});

// ─────────────────────────────────────────────────────────────────────────────
// GET/POST /api/ctwa/capi-config
// Phase 5: Save and load CAPI (Conversions API) configuration.
// ─────────────────────────────────────────────────────────────────────────────
router.get('/capi-config', async (req, res) => {
    try {
        const user = await User.findByPk(req.user.id);
        const capiConfig = user.capiConfig || {};
        res.json({
            pixelId: capiConfig.pixelId || '',
            accessToken: capiConfig.accessToken ? '••••••••' : '',
            testEventCode: capiConfig.testEventCode || '',
            configured: !!(capiConfig.pixelId && capiConfig.accessToken)
        });
    } catch (err) {
        console.error('[CAPI CONFIG GET ERROR]', err.message);
        res.status(500).json({ error: 'Failed to load CAPI config' });
    }
});

router.post('/capi-config', async (req, res) => {
    try {
        const { pixelId, accessToken, testEventCode } = req.body;
        if (!pixelId || !accessToken) {
            return res.status(400).json({ error: 'Pixel ID and Access Token are required' });
        }

        const user = await User.findByPk(req.user.id);
        
        // Only update accessToken if it's not the masked placeholder
        const existingConfig = user.capiConfig || {};
        const newConfig = {
            pixelId,
            accessToken: accessToken === '••••••••' ? existingConfig.accessToken : accessToken,
            testEventCode: testEventCode || ''
        };

        user.capiConfig = newConfig;
        await user.save();

        console.log(`[CAPI] Config saved for user ${req.user.id}`);
        res.json({ success: true });
    } catch (err) {
        console.error('[CAPI CONFIG POST ERROR]', err.message);
        res.status(500).json({ error: 'Failed to save CAPI config' });
    }
});

// ─────────────────────────────────────────────────────────────────────────────
// POST /api/ctwa/capi-test
// Fire a test Lead event to Meta Conversions API.
// ─────────────────────────────────────────────────────────────────────────────
router.post('/capi-test', async (req, res) => {
    try {
        const user = await User.findByPk(req.user.id);
        const capiConfig = user.capiConfig || {};

        if (!capiConfig.pixelId || !capiConfig.accessToken) {
            return res.status(400).json({ error: 'CAPI not configured. Save your Pixel ID and Access Token first.' });
        }

        const eventData = {
            data: [{
                event_name: 'Lead',
                event_time: Math.floor(Date.now() / 1000),
                action_source: 'system_generated',
                user_data: {
                    client_user_agent: 'BlueTick-CAPI-Test/1.0'
                }
            }]
        };

        if (capiConfig.testEventCode) {
            eventData.test_event_code = capiConfig.testEventCode;
        }

        const capiRes = await axios.post(
            `${GRAPH_URL}/${capiConfig.pixelId}/events`,
            eventData,
            {
                params: { access_token: capiConfig.accessToken },
                headers: { 'Content-Type': 'application/json' }
            }
        );

        console.log(`[CAPI TEST] Event sent successfully:`, capiRes.data);
        res.json({ success: true, response: capiRes.data });
    } catch (err) {
        console.error('[CAPI TEST ERROR]', err?.response?.data || err.message);
        res.status(500).json({ 
            error: err?.response?.data?.error?.message || 'Failed to send test event',
            details: err?.response?.data 
        });
    }
});

// ─────────────────────────────────────────────────────────────────────────────
// Helper: Fire CAPI event (used by webhook when CTWA leads arrive)
// ─────────────────────────────────────────────────────────────────────────────
const fireCapiEvent = async (userId, eventName, userData = {}) => {
    try {
        const user = await User.findByPk(userId);
        const capiConfig = user?.capiConfig;
        if (!capiConfig?.pixelId || !capiConfig?.accessToken) return;

        const eventData = {
            data: [{
                event_name: eventName,
                event_time: Math.floor(Date.now() / 1000),
                action_source: 'system_generated',
                user_data: {
                    ...userData,
                    client_user_agent: 'BlueTick-CAPI/1.0'
                }
            }]
        };

        if (capiConfig.testEventCode) {
            eventData.test_event_code = capiConfig.testEventCode;
        }

        await axios.post(
            `${GRAPH_URL}/${capiConfig.pixelId}/events`,
            eventData,
            {
                params: { access_token: capiConfig.accessToken },
                headers: { 'Content-Type': 'application/json' }
            }
        );

        console.log(`[CAPI] ${eventName} event fired for user ${userId}`);
    } catch (err) {
        console.error(`[CAPI] Failed to fire ${eventName}:`, err?.response?.data?.error?.message || err.message);
    }
};

module.exports = router;
module.exports.fireCapiEvent = fireCapiEvent;
