const express = require('express');
const router = express.Router();
const Label = require('../models/Label');
const Contact = require('../models/Contact');
const Conversation = require('../models/Conversation');
const auth = require('../middleware/auth');
const { getUserPlanLimits, checkLimit, getTagCount } = require('../utils/planLimits');

// Rewrite the copies of a label held on the account's contacts and conversations: one UPDATE per table
// (plan 7.1, Phase 3). Before 13 Dec 2026 every contact and conversation of the account was read in
// batches and the ones carrying the label were saved one at a time (#48).
//   replacement = { id, name, color } to rename / recolour, or null to remove the label
async function rewriteLabels(userId, labelId, replacement) {
    const { sequelize } = require('../config/database');
    const newLabels = replacement
        ? `(SELECT json_agg(CASE WHEN t.e->>'id' = :labelId THEN CAST(:replacement AS json) ELSE t.e END ORDER BY t.ord)
              FROM json_array_elements("labels") WITH ORDINALITY AS t(e, ord))`
        : `COALESCE((SELECT json_agg(t.e ORDER BY t.ord)
              FROM json_array_elements("labels") WITH ORDINALITY AS t(e, ord)
             WHERE t.e->>'id' IS DISTINCT FROM :labelId), '[]'::json)`;
    for (const table of ['Contacts', 'Conversations']) {
        await sequelize.query(`
            UPDATE "${table}" SET "labels" = ${newLabels}, "updatedAt" = NOW()
             WHERE "userId" = :userId AND json_typeof("labels") = 'array'
               AND EXISTS (SELECT 1 FROM json_array_elements("labels") AS x(e) WHERE x.e->>'id' = :labelId)`,
            { replacements: { userId, labelId: String(labelId), replacement: replacement ? JSON.stringify(replacement) : null } });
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
        await rewriteLabels(ownerId, label.id, updated);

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
        await rewriteLabels(ownerId, labelId, null);

        res.json({ msg: 'Label removed' });
    } catch (err) {
        console.error(err.message);
        res.status(500).send('Server Error');
    }
});

module.exports = router;
module.exports.rewriteLabels = rewriteLabels;
