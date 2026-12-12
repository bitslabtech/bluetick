const express = require('express');
const router = express.Router();
const Label = require('../models/Label');
const Contact = require('../models/Contact');
const Conversation = require('../models/Conversation');
const auth = require('../middleware/auth');
const { forEachBatch } = require('../utils/forEachBatch');
const { getUserPlanLimits, checkLimit, getTagCount } = require('../utils/planLimits');

// Apply `change` to every contact and conversation carrying the label, a batch at a time (#48)
async function rewriteLabels(userId, labelId, change) {
    for (const Model of [Contact, Conversation]) {
        await forEachBatch(Model, { where: { userId }, attributes: ['id', 'labels'] }, async (rows) => {
            for (const row of rows) {
                if (row.labels && row.labels.some(l => l.id === labelId)) {
                    await row.update({ labels: change(row.labels) });
                }
            }
        });
    }
}

// GET /api/labels - Get all labels for user
router.get('/', auth, async (req, res) => {
    try {
        const ownerId = req.user.parentUserId || req.user.id;
        const labels = await Label.findAll({
            where: { userId: ownerId },
            order: [['createdAt', 'DESC']]
        });
        res.json(labels);
    } catch (err) {
        console.error(err.message);
        res.status(500).send('Server Error');
    }
});

// POST /api/labels - Create a new label
router.post('/', auth, async (req, res) => {
    try {
        const ownerId = req.user.parentUserId || req.user.id;
        const limits = await getUserPlanLimits(ownerId);
        const tagCount = await getTagCount(ownerId);

        const limitCheck = checkLimit(tagCount, limits.tagLimit);
        if (!limitCheck.allowed) {
            return res.status(403).json({ 
                msg: `Plan limit reached: You can only have up to ${limitCheck.limit} Tags/Labels.` 
            });
        }

        const { name, color } = req.body;
        if (!name) return res.status(400).json({ msg: 'Label name is required' });

        const newLabel = await Label.create({
            name,
            color: color || '#3b82f6',
            userId: ownerId
        });

        res.json(newLabel);
    } catch (err) {
        console.error(err.message);
        res.status(500).send('Server Error');
    }
});

// PUT /api/labels/:id - Update a label
router.put('/:id', auth, async (req, res) => {
    try {
        const ownerId = req.user.parentUserId || req.user.id;
        const { name, color } = req.body;
        const label = await Label.findOne({ where: { id: req.params.id, userId: ownerId } });

        if (!label) return res.status(404).json({ msg: 'Label not found' });

        if (name) label.name = name;
        if (color) label.color = color;

        await label.save();

        // Update the copies held on contacts and conversations
        const updated = { id: label.id, name: label.name, color: label.color };
        await rewriteLabels(ownerId, label.id, labels => labels.map(l => l.id === label.id ? updated : l));

        res.json(label);
    } catch (err) {
        console.error(err.message);
        res.status(500).send('Server Error');
    }
});

// DELETE /api/labels/:id - Delete a label
router.delete('/:id', auth, async (req, res) => {
    try {
        const ownerId = req.user.parentUserId || req.user.id;
        const labelId = req.params.id;
        const label = await Label.findOne({ where: { id: labelId, userId: ownerId } });
        if (!label) return res.status(404).json({ msg: 'Label not found' });

        await label.destroy();

        // Remove the copies held on contacts and conversations
        await rewriteLabels(ownerId, labelId, labels => labels.filter(l => l.id !== labelId));

        res.json({ msg: 'Label removed' });
    } catch (err) {
        console.error(err.message);
        res.status(500).send('Server Error');
    }
});

module.exports = router;
