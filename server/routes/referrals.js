const express = require('express');
const router = express.Router();
const auth = require('../middleware/auth');
const User = require('../models/User');
const ReferralReward = require('../models/ReferralReward');
const SystemConfig = require('../models/SystemConfig');
const { sendAdminAlert } = require('../services/systemMessenger');

// GET /api/referrals/stats
router.get('/stats', auth, async (req, res) => {
    try {
        const userId = req.user.realId || req.user.id;
        
        // 1. Get user to find their referral code
        const user = await User.findByPk(userId);
        if (!user) return res.status(404).json({ error: 'User not found' });

        if (!user.referralCode) {
            // First visit: create the code once. Only fills an empty code, so two first visits at the
            // same time cannot give the user two different codes (database plan, Phase 4.3)
            const crypto = require('crypto');
            const code = crypto.randomBytes(4).toString('hex').toUpperCase();
            await User.update({ referralCode: code }, { where: { id: user.id, referralCode: null } });
            await user.reload({ attributes: ['referralCode'] });
        }

        // 2. Get all users who they referred
        const referredUsers = await User.findAll({
            where: { referredBy: userId },
            attributes: ['id', 'name', 'email', 'createdAt']
        });

        // 3. Get all rewards they have earned
        const rewards = await ReferralReward.findAll({
            where: { referrerId: userId }
        });

        // 4. Map statuses
        // A user is "pending" if they exist in referredUsers but there is NO corresponding reward log for them.
        // A user is "paid" if there is a reward log for them.
        const referralStats = referredUsers.map(refUser => {
            const hasPurchased = rewards.some(r => r.referredUserId === refUser.id);
            return {
                id: refUser.id,
                name: refUser.name,
                email: refUser.email,
                joinedAt: refUser.createdAt,
                status: hasPurchased ? 'Converted' : 'Pending'
            };
        });

        // 5. Calculate total earnings (this requires parsing the JSON rewardLog if needed, 
        // but for now we can just return the raw logs to the frontend, or aggregate)
        let totalMonthsEarned = 0;
        rewards.forEach(r => {
            if (r.rewardLog && Array.isArray(r.rewardLog.referrerRewards)) {
                r.rewardLog.referrerRewards.forEach(reward => {
                    if (reward.type === 'validity_months') totalMonthsEarned += reward.value;
                });
            }
        });

        // 6. Provide the active rules so UI knows what to advertise
        const config = await SystemConfig.getCachedConfig();
        const activeRules = config.settings?.referralRules || null;

        res.json({
            referralCode: user.referralCode,
            activeRules,
            stats: referralStats,
            totals: {
                totalInvited: referredUsers.length,
                totalConverted: rewards.length,
                totalMonthsEarned
            }
        });
    } catch (error) {
        console.error('[REFERRALS STATS]', error);
        res.status(500).json({ error: 'Failed to fetch referral stats' });
    }
});


// POST /api/referrals/apply-partner
// Allows an eligible user to apply for Tech Partner status
router.post('/apply-partner', auth, async (req, res) => {
    try {
        const userId = req.user.realId || req.user.id;
        const user = await User.findByPk(userId);
        if (!user) return res.status(404).json({ error: 'User not found' });

        // Already a partner or pending
        if (user.techPartnerStatus === 'approved') {
            return res.status(400).json({ error: 'You are already an approved Tech Partner.' });
        }
        if (user.techPartnerStatus === 'pending') {
            return res.status(400).json({ error: 'Your application is already under review.' });
        }

        // Check system config for eligibility rules
        const config = await SystemConfig.getCachedConfig();
        const tpConfig = config.settings?.techPartnerProgram || {};

        if (!tpConfig.enabled) {
            return res.status(403).json({ error: 'The Tech Partner program is currently disabled.' });
        }

        // Eligibility: must have purchased a yearly plan (if requiresYearlyPlan is true)
        if (tpConfig.requiresYearlyPlan !== false) {
            const { Op } = require('sequelize');
            const Transaction = require('../models/Transaction');
            const Plan = require('../models/Plan');

            // Match the PERIOD actually bought (M4), not current plan names: a rename
            // can't break this, and multi-period plans (interval='month' with a yearly
            // option) now count. For legacy completed rows that predate billingInterval,
            // fall back to the old name match so past yearly buyers aren't dropped.
            const yearlyPlans = await Plan.findAll({ where: { interval: 'year' }, attributes: ['name'] });
            const yearlyPlanNames = yearlyPlans.map(p => p.name);
            const yearlyOr = [{ billingInterval: 'year' }];
            if (yearlyPlanNames.length) {
                yearlyOr.push({ billingInterval: { [Op.is]: null }, planName: yearlyPlanNames });
            }

            const hasYearlyPurchase = await Transaction.count({
                where: {
                    userId,
                    status: 'COMPLETED',
                    kind: 'plan',
                    [Op.or]: yearlyOr
                }
            });

            if (!hasYearlyPurchase) {
                return res.status(403).json({
                    error: 'Eligibility requirement not met. You must have purchased at least one annual plan to apply for Tech Partner status.'
                });
            }
        }

        user.techPartnerStatus = 'pending';
        await user.save();

        // 🚨 WA ADMIN NOTIFICATION - TECH PARTNER APPLICATION
        try {
            await sendAdminAlert('tech_partner_request', `New Tech Partner application from ${user.name}`, {
                name: user.name,
                company: user.company || user.name
            });
        } catch (waErr) { console.error('[WA ALERT] tech_partner_request failed:', waErr.message); }

        res.json({ success: true, message: 'Your Tech Partner application has been submitted. We will review it shortly.' });
    } catch (error) {
        console.error('[TECH PARTNER APPLY]', error);
        res.status(500).json({ error: 'Failed to submit application.' });
    }
});

// GET /api/referrals/tech-partner
// Returns earnings, balance, and payout history for an approved Tech Partner
router.get('/tech-partner', auth, async (req, res) => {
    try {
        const userId = req.user.realId || req.user.id;
        const user = await User.findByPk(userId);
        if (!user) return res.status(404).json({ error: 'User not found' });

        if (user.techPartnerStatus !== 'approved') {
            return res.status(403).json({ error: 'Access denied. You are not an approved Tech Partner.' });
        }

        const TechPartnerEarning = require('../models/TechPartnerEarning');
        const config = await SystemConfig.getCachedConfig();
        const tpConfig = config.settings?.techPartnerProgram || {};

        // Fetch all earning records
        const earnings = await TechPartnerEarning.findAll({
            where: { referrerId: userId },
            order: [['createdAt', 'DESC']]
        });

        // Aggregate stats
        const totalEarned = earnings.reduce((sum, e) => sum + (e.commissionAmount || 0), 0);
        const totalPaid = earnings.filter(e => e.status === 'paid').reduce((sum, e) => sum + e.commissionAmount, 0);
        const totalPending = earnings.filter(e => e.status === 'pending').reduce((sum, e) => sum + e.commissionAmount, 0);

        // Count referred users
        const referredUsers = await User.findAll({
            where: { referredBy: userId },
            attributes: ['id', 'name', 'email', 'createdAt', 'plan', 'planStatus']
        });

        const TechPartner = require('../models/TechPartner');
        const tpProfile = await TechPartner.findOne({ where: { userId } });

        res.json({
            techPartnerStatus: user.techPartnerStatus,
            techPartnerBalance: user.techPartnerBalance || 0,
            partnerCode: tpProfile ? tpProfile.code : user.id,
            minPayoutBalance: tpConfig.minPayoutBalance || 10000,
            commissionRate: tpProfile && tpProfile.commissionType === 'percentage' ? tpProfile.commissionValue : (tpConfig.commissionRate || 20),
            stats: {
                totalEarned: Math.round(totalEarned * 100) / 100,
                totalPaid: Math.round(totalPaid * 100) / 100,
                totalPending: Math.round(totalPending * 100) / 100,
                totalReferrals: referredUsers.length
            },
            leads: referredUsers,
            assets: tpConfig.assets || [],
            earnings: earnings.map(e => ({
                id: e.id,
                planName: e.planName,
                planPrice: e.planPrice,
                commissionRate: e.commissionRate,
                commissionAmount: e.commissionAmount,
                currency: e.currency,
                status: e.status,
                paidAt: e.paidAt,
                createdAt: e.createdAt
            }))
        });
    } catch (error) {
        console.error('[TECH PARTNER DASHBOARD]', error);
        res.status(500).json({ error: 'Failed to fetch tech partner data.' });
    }
});

// GET /api/referrals/tech-partner/coupons
router.get('/tech-partner/coupons', auth, async (req, res) => {
    try {
        const userId = req.user.realId || req.user.id;
        const TechPartner = require('../models/TechPartner');
        const Coupon = require('../models/Coupon');
        
        const tpProfile = await TechPartner.findOne({ where: { userId } });
        if (!tpProfile) return res.json([]);
        
        const coupons = await Coupon.findAll({ where: { techPartnerId: tpProfile.id }, order: [['createdAt', 'DESC']] });
        res.json(coupons);
    } catch (error) {
        res.status(500).json({ error: 'Failed to fetch coupons' });
    }
});

// POST /api/referrals/tech-partner/coupons
router.post('/tech-partner/coupons', auth, async (req, res) => {
    try {
        const userId = req.user.realId || req.user.id;
        const { code, discountValue, discountType, maxUses, expiryDate } = req.body; // usually flat discount is safer
        
        const TechPartner = require('../models/TechPartner');
        const Coupon = require('../models/Coupon');
        
        const tpProfile = await TechPartner.findOne({ where: { userId } });
        if (!tpProfile) return res.status(403).json({ error: 'Not an approved partner' });

        // Basic shape checks. The real limit is enforced at checkout: a partner coupon only
        // works for that partner's referrals and never exceeds the partner's commission
        // on that purchase (utils/partnerCoupon.js) — this also covers older coupons.
        const type = discountType || 'fixed';
        const value = parseFloat(discountValue);
        if (!code || typeof code !== 'string' || !code.trim()) {
            return res.status(400).json({ error: 'Coupon code is required.' });
        }
        if (!['percentage', 'fixed'].includes(type)) {
            return res.status(400).json({ error: 'Discount type must be percentage or fixed.' });
        }
        if (!Number.isFinite(value) || value <= 0) {
            return res.status(400).json({ error: 'Discount must be greater than 0.' });
        }

        // Ensure code doesn't exist globally
        const existing = await Coupon.findOne({ where: { code: code.trim().toUpperCase() } });
        if (existing) return res.status(400).json({ error: 'This coupon code is already taken globally. Try another one.' });

        const config = require('../models/SystemConfig');
        const sysConfig = await config.getCachedConfig();
        const tpConfig = sysConfig.settings?.techPartnerProgram || {};
        const maxCommission = tpProfile.commissionType === 'percentage' ? tpProfile.commissionValue : (tpConfig.commissionRate || 20);

        if (type === 'percentage' && value > maxCommission) {
            return res.status(400).json({ error: `Discount cannot exceed your commission rate (${maxCommission}%).` });
        }

        const newCoupon = await Coupon.create({
            code: code.trim().toUpperCase(),
            discountType: type,
            discountValue: value,
            maxUses: maxUses || 0,
            expiryDate: expiryDate || null,
            techPartnerId: tpProfile.id,
            isActive: true
        });

        res.status(201).json(newCoupon);
    } catch (error) {
        res.status(500).json({ error: 'Failed to create coupon' });
    }
});

// DELETE /api/referrals/tech-partner/coupons/:id
router.delete('/tech-partner/coupons/:id', auth, async (req, res) => {
    try {
        const userId = req.user.realId || req.user.id;
        const TechPartner = require('../models/TechPartner');
        const Coupon = require('../models/Coupon');
        
        const tpProfile = await TechPartner.findOne({ where: { userId } });
        if (!tpProfile) return res.status(403).json({ error: 'Not an approved partner' });

        const coupon = await Coupon.findByPk(req.params.id);
        if (!coupon || coupon.techPartnerId !== tpProfile.id) {
            return res.status(404).json({ error: 'Coupon not found or unauthorized' });
        }

        await coupon.destroy();
        res.json({ success: true, message: 'Coupon deleted successfully' });
    } catch (error) {
        res.status(500).json({ error: 'Failed to delete coupon' });
    }
});

// POST /api/referrals/tech-partner/request-payout
// Allows an approved tech partner to request a manual payout
router.post('/tech-partner/request-payout', auth, async (req, res) => {
    try {
        const userId = req.user.realId || req.user.id;
        const user = await User.findByPk(userId);
        if (!user) return res.status(404).json({ error: 'User not found' });

        if (user.techPartnerStatus !== 'approved') {
            return res.status(403).json({ error: 'You must be an approved Tech Partner to request a payout.' });
        }

        const balance = parseFloat(user.techPartnerBalance || 0);
        const config = await SystemConfig.getCachedConfig();
        const minPayout = config.settings?.techPartnerProgram?.minPayoutBalance || 10000;

        if (balance < minPayout) {
            return res.status(400).json({
                error: `Minimum payout balance is ₹${minPayout}. Your current balance is ₹${balance.toFixed(2)}.`
            });
        }

        // 🚨 WA ADMIN NOTIFICATION - PAYOUT REQUESTED
        try {
            await sendAdminAlert('payout_request', `Tech Partner ${user.name} requested a payout of ₹${balance}`, {
                name: user.name,
                amount: `₹${balance.toFixed(2)}`
            });
        } catch (waErr) { console.error('[WA ALERT] payout_request failed:', waErr.message); }

        res.json({
            success: true,
            message: `Payout request for ₹${balance.toFixed(2)} submitted. Our team will process it within 3-5 business days.`,
            requestedAmount: balance
        });
    } catch (error) {
        console.error('[PAYOUT REQUEST]', error);
        res.status(500).json({ error: 'Failed to submit payout request.' });
    }
});

module.exports = router;

