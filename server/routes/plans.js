const express = require('express');
const router = express.Router();
const Plan = require('../models/Plan');
const { Op } = require('sequelize');
const auth = require('../middleware/auth');
const admin = require('../middleware/admin');
const logActivity = require('../utils/logger');
const cacheManager = require('../utils/cacheManager');
const axios = require('axios');
const Settings = require('../models/Settings');
const SystemConfig = require('../models/SystemConfig');
const User = require('../models/User');
const Transaction = require('../models/Transaction');
const { INTERNAL_PLAN_NAMES } = require('../utils/planRules');
const _publicPlansCache = cacheManager.createSimpleCache('public_plans', 60_000);

// Reserved prefixes used by Transaction.planName for non-plan line items.
const RESERVED_PLAN_NAME_PREFIX = /^(Store|Addon):/i;

// How many accounts / open orders still point at a plan by this name.
// Accounts and orders reference a plan only by its name, so a rename or delete
// while anyone is on the plan would orphan them (see plan-ids audit, C1/C2/H2).
async function planUsage(plan) {
    const byName = plan.name;
    const ofPlan = [{ planId: plan.id }, { planName: byName }];
    const [users, onlineOrders, bankRequests] = await Promise.all([
        // Deleted accounts keep their plan name on record but are not subscribers
        User.count({ where: { [Op.or]: [{ planId: plan.id }, { plan: byName }], status: { [Op.ne]: 'deleted' } } }),
        Transaction.count({ where: { [Op.or]: ofPlan, status: 'PENDING' } }),
        // Bank transfers waiting for (or in the middle of) approval: approval needs the plan to exist.
        Transaction.count({ where: { [Op.or]: ofPlan, status: ['PENDING_APPROVAL', 'LOCKED'] } })
    ]);
    const pendingOrders = onlineOrders + bankRequests;
    return { users, pendingOrders, bankRequests, inUse: users > 0 || pendingOrders > 0 };
}

// GET All Plans (Admin - shows all plans, including hidden/internal). L6: this
// must be admin-only — the public pricing pages use GET /public instead.
router.get('/', auth, admin, async (req, res) => {
    try {
        const plans = await Plan.findAll({
            order: [['price', 'ASC']]
        });
        res.json(plans);
    } catch (err) {
        console.error("Fetch Plans Error:", err);
        res.status(500).json({ error: 'Server Error' });
    }
});

// GET Public Plans Only (for landing page pricing)
router.get('/public', async (req, res) => {
    try {
        const cached = _publicPlansCache.get();
        if (cached) return res.json(cached);

        const plans = await Plan.findAll({
            where: {
                isPublic: true,
                isActive: true,
                name: { [Op.notIn]: require('../utils/planRules').INTERNAL_PLAN_NAMES }
            },
            order: [['price', 'ASC']]
        });
        _publicPlansCache.set(plans);
        res.json(plans);
    } catch (err) {
        console.error("Fetch Public Plans Error:", err);
        res.status(500).json({ error: 'Server Error' });
    }
});

//GET Default Plan
router.get('/default', async (req, res) => {
    try {
        const defaultPlan = await Plan.findOne({
            where: { isDefault: true }
        });
        // Fallback if no default plan exists
        if (!defaultPlan) {
            return res.json({ name: 'Free', messageLimit: 30, contactLimit: 10, templateLimit: 2 });
        }
        res.json(defaultPlan);
    } catch (err) {
        console.error("Fetch Default Plan Error:", err);
        res.status(500).json({ error: 'Server Error' });
    }
});

const _metaRatesCache = cacheManager.createSimpleCache('meta_rates', 24 * 60 * 60 * 1000); // 24-hour TTL

// GET a single plan by id for the public signup/checkout pages. Closes the L6
// leak (GET / is now admin-only) without breaking signup links that point at a
// specific plan id. Only purchasable plans (public or the default, never
// internal/hidden) are served — the same plans sign-up will actually honour.
router.get('/:id/public', async (req, res) => {
    try {
        const plan = await Plan.findByPk(req.params.id);
        if (!plan) return res.status(404).json({ error: 'Plan not found' });
        const { isPlanPurchasable } = require('../utils/planRules');
        if (!isPlanPurchasable(plan, null)) return res.status(404).json({ error: 'Plan not found' });
        res.json(plan);
    } catch (err) {
        console.error('Fetch Public Plan Error:', err);
        res.status(500).json({ error: 'Server Error' });
    }
});

/**
 * Persist admin-set rates to SystemConfig.settings so they survive
 * server restarts and are served consistently across all instances.
 */
async function persistMetaRates(rates) {
    try {
        const config = await SystemConfig.getConfig();
        const currentSettings = config.settings || {};
        await config.update({
            settings: {
                ...currentSettings,
                metaRatesCache: {
                    ...rates,
                    persistedAt: new Date().toISOString()
                }
            }
        });
    } catch (err) {
        console.warn('[META RATES] Could not persist rates to DB:', err.message);
    }
}

/**
 * Read the admin-set Meta rates from DB.
 * Returns null if no rates have been configured yet.
 */
async function getPersistedMetaRates() {
    try {
        const config = await SystemConfig.getCachedConfig();
        return config.settings?.metaRatesCache || null;
    } catch (err) {
        console.warn('[META RATES] Could not read rates from DB:', err.message);
        return null;
    }
}

// GET /api/plans/meta-rates
// Returns WhatsApp per-message template rates (24h server-side cache).
// Rates are configured by the admin via POST /api/plans/meta-rates (auth required).
// Returns null if no rates have been configured yet — UI hides section.
router.get('/meta-rates', async (req, res) => {
    try {
        // Serve from 24h in-memory cache first
        const cached = _metaRatesCache.get();
        if (cached) return res.json(cached);

        // Read from DB (admin-configured)
        const rates = await getPersistedMetaRates();
        if (rates) {
            _metaRatesCache.set(rates);
            return res.json(rates);
        }

        // No rates configured yet — UI will hide the section
        return res.json(null);
    } catch (err) {
        console.error('[META RATES] Unexpected error:', err);
        res.json(null);
    }
});


// Protect all subsequent routes with Auth + Admin
router.use(auth, admin);

// POST /api/plans/meta-rates (Admin only)
// Set/update the WhatsApp per-message template rates shown on pricing cards.
// Admin looks up the official rates from Meta's pricing page and enters them here.
// Rates are stored in SystemConfig.settings.metaRatesCache and cached in-memory for 24h.
router.post('/meta-rates', async (req, res) => {
    try {
        const { marketing, utility, authentication, currency, symbol, country,
            serviceAfterFree, authenticationInternational, gstPercent } = req.body;

        if (!marketing || !utility || !authentication) {
            return res.status(400).json({ error: 'marketing, utility, and authentication rates are required' });
        }

        // Optional numbers used by the Usage & Spend page estimate; blank means "not set".
        const optNum = (v) => (v === undefined || v === null || String(v).trim() === '' ? null : Number(v));
        const extra = { serviceAfterFree: optNum(serviceAfterFree), authenticationInternational: optNum(authenticationInternational), gstPercent: optNum(gstPercent) };
        for (const [k, v] of Object.entries(extra)) {
            if (v !== null && (!Number.isFinite(v) || v < 0)) return res.status(400).json({ error: `${k} must be a number of 0 or more` });
        }

        const rates = {
            currency: currency || 'INR',
            symbol: symbol || '\u20B9',
            country: country || 'India',
            source: 'admin',
            updatedAt: new Date().toISOString(),
            rates: {
                marketing: String(marketing),
                utility: String(utility),
                authentication: String(authentication),
                service: 'Free'
            },
            // Rates above exclude GST; Meta adds GST (18% in India) on its invoice.
            serviceAfterFree: extra.serviceAfterFree,
            authenticationInternational: extra.authenticationInternational,
            gstPercent: extra.gstPercent ?? 18
        };

        await persistMetaRates(rates);
        _metaRatesCache.set(rates); // Update in-memory cache immediately
        res.json({ success: true, rates });
    } catch (err) {
        console.error('[META RATES] Error saving rates:', err);
        res.status(500).json({ error: 'Server Error' });
    }
});

// POST Create Plan
router.post('/', async (req, res) => {
    try {
        const { 
            name, description, price, monthlyPrice, halfYearlyPrice, yearlyPrice, currency, interval, 
            features, color, isPopular, isActive, isDefault, isPublic, messageLimit, contactLimit, 
            templateLimit, aiTokensAllowance, includedAddons, teamMemberLimit, allowApiAccess, trialDays,
            quickReplyLimit, tagLimit, groupLimit, allowCtwaAnalytics, allowMetaAds,
            allowVcard, vcardLimit, coreFeatures, taxEnabled, taxText
        } = req.body;

        if (!name) return res.status(400).json({ error: 'Plan name is required' });

        const isDef = (isDefault === true || isDefault === 'true' || isDefault === 1 || isDefault === '1');
        // If setting as default, unset all other defaults first
        if (isDef) {
            await Plan.update(
                { isDefault: false },
                { where: { isDefault: true } }
            );
        }

        const plan = await Plan.create({
            name,
            description,
            price,
            monthlyPrice,
            halfYearlyPrice,
            yearlyPrice,
            currency,
            interval,
            messageLimit,
            contactLimit,
            templateLimit,
            quickReplyLimit: quickReplyLimit || 10,
            tagLimit: tagLimit || 10,
            groupLimit: groupLimit || 5,
            teamMemberLimit: teamMemberLimit || 0,
            aiTokensAllowance: aiTokensAllowance || 0,
            includedAddons: includedAddons || [],
            trialDays: trialDays || 0,
            features,
            coreFeatures: coreFeatures || [],
            color,
            isPopular,
            isActive,
            allowApiAccess: allowApiAccess || false,
            allowCtwaAnalytics: allowCtwaAnalytics || false,
            allowMetaAds: allowMetaAds || false,
            allowVcard: allowVcard || false,
            vcardLimit: vcardLimit || 0,
            isDefault: isDefault || false,
            isPublic: isPublic !== undefined ? isPublic : true,
            taxEnabled: taxEnabled || false,
            taxText: taxText || 'excluding 18% GST'
        });

        // Sync core features across all plans
        if (coreFeatures && Array.isArray(coreFeatures)) {
            const newFeatures = coreFeatures.map(f => f.name).filter(name => name && name.trim() !== '');
            if (newFeatures.length > 0) {
                const otherPlans = await Plan.findAll({ where: { id: { [Op.ne]: plan.id } } });
                for (let otherPlan of otherPlans) {
                    let otherFeatures = [...(otherPlan.coreFeatures || [])];
                    let modified = false;
                    for (let featureName of newFeatures) {
                        if (!otherFeatures.find(f => f.name === featureName)) {
                            otherFeatures.push({ name: featureName, qty: '' });
                            modified = true;
                        }
                    }
                    if (modified) {
                        await otherPlan.update({ coreFeatures: otherFeatures });
                    }
                }
            }
        }

        // Invalidate public plans cache
        cacheManager.invalidate('public_plans');

        // Log Activity
        await logActivity(req, 'Plan Created', `Admin created plan: ${name} (${price} ${currency})${isDefault ? ' [DEFAULT]' : ''}`);

        res.json(plan);
    } catch (err) {
        console.error("Create Plan Error:", err);
        res.status(500).json({ error: err.message });
    }
});

// PUT Update Plan
router.put('/:id', async (req, res) => {
    try {
        const plan = await Plan.findByPk(req.params.id);
        if (!plan) return res.status(404).json({ error: 'Plan not found' });

        // --- Rename guards (accounts/orders reference a plan only by name) ---
        if (typeof req.body.name === 'string') {
            const newName = req.body.name.trim();
            if (!newName) {
                return res.status(400).json({ error: 'Plan name cannot be empty.' });
            }
            const isRename = newName !== plan.name;
            if (isRename) {
                if (plan.isInternal || INTERNAL_PLAN_NAMES.includes(plan.name)) {
                    return res.status(403).json({ error: 'The internal system plan cannot be renamed.' });
                }
                if (RESERVED_PLAN_NAME_PREFIX.test(newName)) {
                    return res.status(400).json({ error: 'Plan names cannot start with "Store:" or "Addon:" (reserved).' });
                }
                const clash = await Plan.findOne({
                    where: { id: { [Op.ne]: plan.id }, name: { [Op.iLike]: newName } }
                });
                if (clash) {
                    return res.status(400).json({ error: `A plan named "${clash.name}" already exists.` });
                }
                // Stage 3 — safe rename: accounts and orders resolve a plan by its id
                // (backfilled), not its name, so a rename no longer orphans anyone.
                // Record the old name as an alias (any lingering name-based resolve
                // still maps here) and propagate the new display name to current
                // subscribers. History (Transaction.planName) is never rewritten.
                const { keyOf } = require('../services/planIds');
                const oldName = plan.name;
                const aliasList = Array.isArray(plan.aliases) ? [...plan.aliases] : [];
                if (oldName && keyOf(oldName) !== keyOf(newName) && !aliasList.some(a => keyOf(a) === keyOf(oldName))) {
                    aliasList.push(oldName);
                }
                req.body.aliases = aliasList;
                // Display copy on subscriber rows (resolve is by id; this just keeps the shown name current).
                await User.update({ plan: newName }, { where: { planId: plan.id } });
            }
            // Store the trimmed name either way.
            req.body.name = newName;
        }

        const isDefUpdate = (req.body.isDefault === true || req.body.isDefault === 'true' || req.body.isDefault === 1 || req.body.isDefault === '1');
        // If setting as default, unset all other defaults first
        if (isDefUpdate) {
            await Plan.update(
                { isDefault: false },
                { where: { isDefault: true, id: { [Op.ne]: req.params.id } } }
            );
        }

        const updates = { ...req.body };
        delete updates.id;
        delete updates.createdAt;
        delete updates.updatedAt;
        await plan.update(updates);

        // Sync core features across all plans
        if (req.body.coreFeatures && Array.isArray(req.body.coreFeatures)) {
            const newFeatures = req.body.coreFeatures.map(f => f.name).filter(name => name && name.trim() !== '');
            if (newFeatures.length > 0) {
                const otherPlans = await Plan.findAll({ where: { id: { [Op.ne]: plan.id } } });
                for (let otherPlan of otherPlans) {
                    let otherFeatures = [...(otherPlan.coreFeatures || [])];
                    let modified = false;
                    for (let featureName of newFeatures) {
                        if (!otherFeatures.find(f => f.name === featureName)) {
                            otherFeatures.push({ name: featureName, qty: '' });
                            modified = true;
                        }
                    }
                    
                    // Reorder otherFeatures to match the newFeatures order
                    const sortedOtherFeatures = [];
                    for (let newFeatName of newFeatures) {
                        const existing = otherFeatures.find(f => f.name === newFeatName);
                        if (existing) {
                            sortedOtherFeatures.push(existing);
                        }
                    }
                    // Append any remaining old features not present in newFeatures
                    for (let oldFeat of otherFeatures) {
                        if (!newFeatures.includes(oldFeat.name)) {
                            sortedOtherFeatures.push(oldFeat);
                        }
                    }
                    
                    if (!modified && JSON.stringify(otherFeatures) !== JSON.stringify(sortedOtherFeatures)) {
                        modified = true;
                    }

                    if (modified) {
                        await otherPlan.update({ coreFeatures: sortedOtherFeatures });
                    }
                }
            }
        }

        // Hard-delete specific feature names from ALL plans if admin requested it
        if (req.body.deleteFeatureNames && Array.isArray(req.body.deleteFeatureNames) && req.body.deleteFeatureNames.length > 0) {
            const toDelete = req.body.deleteFeatureNames.map(n => n.trim()).filter(Boolean);
            const allPlansForDelete = await Plan.findAll();
            for (let p of allPlansForDelete) {
                if (p.coreFeatures) {
                    const filtered = p.coreFeatures.filter(f => !toDelete.includes((f.name || '').trim()));
                    if (filtered.length !== p.coreFeatures.length) {
                        await p.update({ coreFeatures: filtered });
                    }
                }
            }
        } else {
            // Fallback: clean up orphaned features that have no active usage across all plans
            const allPlans = await Plan.findAll();
            const featureUsage = {};
            allPlans.forEach(p => {
                if (p.coreFeatures) {
                    p.coreFeatures.forEach(feat => {
                        if (!featureUsage[feat.name]) featureUsage[feat.name] = 0;
                        if (feat.qty && feat.qty !== '0') featureUsage[feat.name]++;
                    });
                }
            });
            const orphanedFeatures = Object.keys(featureUsage).filter(name => featureUsage[name] === 0);
            if (orphanedFeatures.length > 0) {
                for (let p of allPlans) {
                    if (p.coreFeatures) {
                        const filtered = p.coreFeatures.filter(f => !orphanedFeatures.includes(f.name));
                        if (filtered.length !== p.coreFeatures.length) {
                            await p.update({ coreFeatures: filtered });
                        }
                    }
                }
            }
        }

        // Invalidate public plans cache
        cacheManager.invalidate('public_plans');
        cacheManager.invalidate('seo_render_plans');

        // Log Activity
        await logActivity(req, 'Plan Updated', `Admin updated plan: ${plan.name}${plan.isDefault ? ' [DEFAULT]' : ''}`);

        res.json(plan);
    } catch (err) {
        console.error("Update Plan Error:", err);
        res.status(500).json({ error: err.message });
    }
});

// DELETE Plan
router.delete('/:id', async (req, res) => {
    try {
        const plan = await Plan.findByPk(req.params.id);
        if (!plan) return res.status(404).json({ error: 'Plan not found' });

        // --- Delete guards ---
        if (plan.isInternal || INTERNAL_PLAN_NAMES.includes(plan.name)) {
            return res.status(403).json({ error: 'The internal system plan cannot be deleted.' });
        }
        // New sign-ups are put on the default plan, so it can be neither deleted nor archived.
        if (plan.isDefault) {
            return res.status(409).json({
                error: `"${plan.name}" is the default plan. Make another plan the default first, then you can delete this one.`,
                code: 'PLAN_IS_DEFAULT'
            });
        }
        const usage = await planUsage(plan);

        // Stage 3 (decision #4): with live subscribers or open orders, ARCHIVE
        // instead of hard-deleting. The plan is hidden from sale but existing
        // subscribers keep their planId reference until expiry (no renewal), then
        // hit the checkout wall and pick another plan. A hard delete is allowed only at zero usage.
        if (usage.inUse) {
            await plan.update({ isActive: false, isPublic: false });
            cacheManager.invalidate('public_plans');
            cacheManager.invalidate('seo_render_plans');
            await logActivity(req, 'Plan Archived', `Admin archived plan: ${plan.name} (${usage.users} subscriber(s), ${usage.pendingOrders} pending order(s))`);
            return res.json({
                archived: true,
                message: usage.bankRequests > 0
                    ? `"${plan.name}" was not deleted: ${usage.bankRequests} bank-transfer request(s) for it are waiting for approval. It is archived (hidden from sale) and has ${usage.users} subscriber(s). Approve or reject the request(s) under Purchases.`
                    : `"${plan.name}" has ${usage.users} subscriber(s) and ${usage.pendingOrders} pending order(s), so it was archived (hidden from sale) instead of deleted. Existing subscribers keep it until expiry.`,
                users: usage.users,
                pendingOrders: usage.pendingOrders,
                bankRequests: usage.bankRequests
            });
        }

        const name = plan.name;
        await plan.destroy();

        // Invalidate public plans cache
        cacheManager.invalidate('public_plans');
        cacheManager.invalidate('seo_render_plans');

        // Log Activity
        await logActivity(req, 'Plan Deleted', `Admin deleted plan: ${name}`);

        res.json({ message: 'Plan deleted' });
    } catch (err) {
        console.error("Delete Plan Error:", err);
        res.status(500).json({ error: err.message });
    }
});

module.exports = router;
