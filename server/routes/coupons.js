const express = require('express');
const router = express.Router();
const { Op } = require('sequelize');
const auth = require('../middleware/auth');
const Coupon = require('../models/Coupon');
const User = require('../models/User');
const Transaction = require('../models/Transaction');

// M1: keep applicablePlanIds in step with applicablePlans (names) on save, so a
// coupon's plan restriction survives a plan rename — reads check ids first and
// fall back to names for coupons that predate this. Only runs when the caller
// actually sends applicablePlans (an array); an unset field is left untouched.
async function syncApplicablePlanIds(body) {
    if (!body || !Array.isArray(body.applicablePlans)) return body;
    try {
        const Plan = require('../models/Plan');
        const { planIdOf } = require('../services/planIds');
        const plans = await Plan.findAll({ attributes: ['id', 'name', 'aliases'], raw: true });
        body.applicablePlanIds = body.applicablePlans.map(n => planIdOf(n, plans)).filter(Boolean);
    } catch (e) {
        console.error('[coupons] applicablePlanIds sync skipped:', e.message);
    }
    return body;
}

// Custom Admin Middleware for Coupons
const checkAdmin = async (req, res, next) => {
    try {
        const user = await User.findByPk(req.user.id);
        if (!user || !user.isAdmin) {
            return res.status(403).json({ error: 'Access Denied: Superadmin only.' });
        }
        next();
    } catch (err) {
        res.status(500).json({ error: 'Server error verifying admin status.' });
    }
};

router.use(auth); // Protect all routes

// ==========================================
// ADMIN ROUTES
// ==========================================

// GET all coupons
router.get('/', checkAdmin, async (req, res) => {
    try {
        const coupons = await Coupon.findAll({ order: [['createdAt', 'DESC']] });
        res.json(coupons);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// CREATE a new coupon
router.post('/', checkAdmin, async (req, res) => {
    try {
        await syncApplicablePlanIds(req.body);
        const newCoupon = await Coupon.create(req.body);
        res.status(201).json(newCoupon);
    } catch (err) {
        if (err.name === 'SequelizeUniqueConstraintError') {
            return res.status(400).json({ error: 'Coupon code already exists.' });
        }
        res.status(400).json({ error: err.message });
    }
});

// UPDATE a coupon
router.put('/:id', checkAdmin, async (req, res) => {
    try {
        const coupon = await Coupon.findByPk(req.params.id);
        if (!coupon) return res.status(404).json({ error: 'Coupon not found.' });

        const updates = { ...req.body };
        delete updates.id;
        delete updates.createdAt;
        delete updates.updatedAt;
        await syncApplicablePlanIds(updates);
        await coupon.update(updates);
        res.json(coupon);
    } catch (err) {
        if (err.name === 'SequelizeUniqueConstraintError') {
            return res.status(400).json({ error: 'Coupon code already exists.' });
        }
        res.status(400).json({ error: err.message });
    }
});

// DELETE a coupon
router.delete('/:id', checkAdmin, async (req, res) => {
    try {
        const coupon = await Coupon.findByPk(req.params.id);
        if (!coupon) return res.status(404).json({ error: 'Coupon not found.' });

        await coupon.destroy();
        res.json({ message: 'Coupon deleted successfully.' });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// ==========================================
// USER ROUTES
// ==========================================

// VALIDATE a coupon before purchase
router.post('/validate', async (req, res) => {
    try {
        const { code, planName, planId, planPrice, isUpgrade, interval } = req.body;
        if (!code) return res.status(400).json({ error: 'Coupon code is required.' });

        const coupon = await Coupon.findOne({ where: { code: code.toUpperCase() } });

        if (!coupon) {
            return res.status(404).json({ error: 'Invalid coupon code.' });
        }
        if (!coupon.isActive) {
            return res.status(400).json({ error: 'This coupon is no longer active.' });
        }

        // Check Upgrades
        if (isUpgrade && !coupon.isValidForUpgrades) {
            return res.status(400).json({ error: 'This coupon cannot be used during plan upgrades.' });
        }

        // 1. Check Dates
        const now = new Date();
        if (coupon.startDate) {
            const startDate = new Date(coupon.startDate);
            // Allow up to 24 hours of timezone leniency
            if (startDate.getTime() > now.getTime() + (24 * 60 * 60 * 1000)) {
                return res.status(400).json({ error: 'This coupon is not yet valid.' });
            }
        }
        if (coupon.expiryDate) {
            const expiryDate = new Date(coupon.expiryDate);
            // Add 24 hours to cover the expiry day, plus 24 hours of timezone leeway (Total 48h)
            if (expiryDate.getTime() + (48 * 60 * 60 * 1000) < now.getTime()) {
                return res.status(400).json({ error: 'This coupon has expired.' });
            }
        }

        // 2. Check Global Max Uses
        if (coupon.maxUses > 0 && coupon.usesCount >= coupon.maxUses) {
            return res.status(400).json({ error: 'This coupon has reached its maximum usage limit.' });
        }

        // 3. Check Applicable Plans — id-first (rename-safe, M1), name as fallback
        //    for coupons saved before applicablePlanIds existed.
        if (coupon.applicablePlanIds && coupon.applicablePlanIds.length > 0) {
            let targetPlanId = planId || null;
            if (!targetPlanId && planName) {
                const Plan = require('../models/Plan');
                const p = await Plan.findOne({ where: { name: planName } });
                targetPlanId = p ? p.id : null;
            }
            if (!targetPlanId || !coupon.applicablePlanIds.includes(targetPlanId)) {
                return res.status(400).json({ error: `This coupon is not valid for the ${planName} plan.` });
            }
        } else if (coupon.applicablePlans && coupon.applicablePlans.length > 0) {
            if (!coupon.applicablePlans.includes(planName)) {
                return res.status(400).json({ error: `This coupon is not valid for the ${planName} plan.` });
            }
        }

        // 4. Check Minimum Purchase Amount
        if (coupon.minPurchaseAmount > 0 && parseFloat(planPrice) < coupon.minPurchaseAmount) {
            return res.status(400).json({ error: `Minimum purchase amount of ${coupon.minPurchaseAmount} required for this coupon.` });
        }

        // 5. Check Per-User Limit
        if (coupon.userLimit > 0) {
            const userUsageCount = await Transaction.count({
                where: {
                    userId: req.user.id,
                    couponCode: coupon.code,
                    status: 'COMPLETED'
                }
            });
            if (userUsageCount >= coupon.userLimit) {
                return res.status(400).json({ error: `You have reached the maximum allowed uses (${coupon.userLimit}) for this coupon.` });
            }
        }

        // --- v2 Advanced Constraints ---

        // 6. Check First Purchase Only
        if (coupon.isFirstPurchaseOnly) {
            const anyPastTxn = await Transaction.count({
                where: { userId: req.user.id, status: 'COMPLETED' }
            });
            if (anyPastTxn > 0) {
                return res.status(400).json({ error: 'This coupon is only valid for first-time purchases.' });
            }
        }

        // 7. Check Valid Intervals
        if (coupon.validIntervals && coupon.validIntervals.length > 0) {
            if (!interval || !coupon.validIntervals.includes(interval)) {
                return res.status(400).json({ error: `This coupon is not valid for ${interval} billing.` });
            }
        }

        // 8. Check Allowed Emails/Domains
        if (coupon.allowedEmails && coupon.allowedEmails.length > 0) {
            const userEmail = req.user.email.toLowerCase();
            const isMatch = coupon.allowedEmails.some(allowed => {
                const term = allowed.toLowerCase().trim();
                return term.startsWith('@') ? userEmail.endsWith(term) : userEmail === term;
            });

            if (!isMatch) {
                return res.status(400).json({ error: 'This coupon is not valid for your account.' });
            }
        }

        // Calculate Discount Value for Frontend Preview
        let finalPrice = parseFloat(planPrice);
        let discountAmount = 0;

        if (coupon.discountType === 'percentage') {
            discountAmount = finalPrice * (coupon.discountValue / 100);

            // 9. Apply Max Discount Cap
            if (coupon.maxDiscountCap && coupon.maxDiscountCap > 0 && discountAmount > coupon.maxDiscountCap) {
                discountAmount = coupon.maxDiscountCap;
            }
        } else if (coupon.discountType === 'fixed') {
            discountAmount = coupon.discountValue;
        }

        // Partner coupons: only for that partner's referrals, capped at the partner's commission.
        // Same rule checkout applies (billing.js evaluatePlanCoupon), so the preview matches the charge.
        if (coupon.techPartnerId) {
            const { getPartnerCouponCap } = require('../utils/partnerCoupon');
            const cap = await getPartnerCouponCap(coupon, req.user.id, finalPrice);
            if (!cap.allowed) {
                return res.status(400).json({ error: 'This coupon is only valid for customers referred by its partner.' });
            }
            if (discountAmount > cap.maxDiscount) discountAmount = cap.maxDiscount;
        }

        if (discountAmount > finalPrice) {
            discountAmount = finalPrice; // Can't discount more than the total
        }

        finalPrice = finalPrice - discountAmount;

        res.json({
            message: 'Coupon applied successfully!',
            code: coupon.code,
            discountType: coupon.discountType,
            discountValue: coupon.discountValue,
            calculatedDiscount: discountAmount,
            finalPrice
        });

    } catch (err) {
        console.error('Coupon Validation Error:', err);
        res.status(500).json({ error: 'Failed to validate coupon.' });
    }
});

module.exports = router;
