const express = require('express');
const router = express.Router();
const { Op } = require('sequelize');
const SystemNotification = require('../models/SystemNotification');
const User = require('../models/User');
const Plan = require('../models/Plan');
const auth = require('../middleware/auth');
const admin = require('../middleware/admin');

// 1. GET /api/notifications - Fetch Notifications for Current User
// 1. GET /api/notifications - Fetch Notifications for Current User
// 1. GET /api/notifications - Fetch Notifications for Current User
router.get('/', auth, async (req, res) => {
    try {
        const userId = req.user.id;
        const user = await User.findByPk(userId);

        let whereCondition = { status: 'Sent' };

        // For SuperAdmins, show all sent messages so they can see history easily
        if (!req.user.isAdmin) {
            // Resolve the governing plan by id (rename-safe) and owner-aware for
            // team members (M2), so plan-targeted notices reach the right people.
            const { getAccountPlan } = require('../services/accountPlan');
            const acct = await getAccountPlan(user);
            const planOr = [
                { recipient: 'All Users' },
                { recipient: req.user.email }, // Targeted at specific user email
            ];
            if (acct.planId) planOr.push({ targetPlanId: acct.planId }); // id match (preferred)
            if (acct.plan?.name) planOr.push({ target: `Plan: ${acct.plan.name}` }); // legacy name match
            whereCondition = {
                status: 'Sent',
                createdAt: { [Op.gte]: user.createdAt }, // Only show notifications after joining
                [Op.or]: planOr
            };
        }

        const notifications = await SystemNotification.findAll({
            where: whereCondition,
            order: [['createdAt', 'DESC']],
            limit: 50
        });

        res.json(notifications);
    } catch (err) {
        console.error("Fetch Notifications Error:", err);
        res.status(500).json({ error: 'Server Error' });
    }
});

// 2. POST /api/notifications - Create New Broadcast (Admin Only)
router.post('/', [auth, admin], async (req, res) => {
    try {
        const { title, message, type, targetType, targetValue, buttonName, buttonUrl } = req.body;

        if (!title || !message) {
            return res.status(400).json({ error: 'Title and Message are required' });
        }

        let recipient = 'All Users';
        let target = 'All Users';
        let targetPlanId = null;

        // Targeting Logic
        if (targetType === 'Specific User') {
            const targetedUser = await User.findByPk(targetValue);
            if (!targetedUser) return res.status(404).json({ error: 'User not found' });
            recipient = targetedUser.email; // Store email as recipient identifier
            target = `User: ${targetedUser.name} (${targetedUser.email})`;
        } else if (targetType === 'Plan Subscribers') {
            // Look up by id when given an id, else by name. Comparing a name with the uuid id column
            // makes Postgres fail ("invalid input syntax for type uuid"), which is what broke sending.
            const isId = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(targetValue || ''));
            const plan = await Plan.findOne({ where: isId ? { id: targetValue } : { name: String(targetValue || '') } });
            if (!plan) return res.status(404).json({ error: 'Plan not found' });

            recipient = 'Plan Subscribers';
            target = `Plan: ${plan.name}`;
            targetPlanId = plan.id; // id match (rename-safe); target name kept for display/legacy
        }

        const newNotification = await SystemNotification.create({
            title,
            message,
            type: type || 'Info',
            recipient,
            target,
            targetPlanId,
            buttonName: buttonName || null,
            buttonUrl: buttonUrl || null,
            status: 'Sent'
        });

        res.json(newNotification);
    } catch (err) {
        console.error("Create Notification Error:", err);
        res.status(500).json({ error: 'Server Error' });
    }
});

// 3. DELETE /api/notifications/:id - Delete Notification (Admin Only)
router.delete('/:id', [auth, admin], async (req, res) => {
    try {
        const { id } = req.params;
        const deleted = await SystemNotification.destroy({ where: { id } });
        if (!deleted) return res.status(404).json({ error: 'Notification not found' });
        res.json({ message: 'Notification deleted' });
    } catch (err) {
        console.error("Delete Notification Error:", err);
        res.status(500).json({ error: 'Server Error' });
    }
});

module.exports = router;
