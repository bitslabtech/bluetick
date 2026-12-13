const express = require('express');
const router = express.Router();
const Group = require('../models/Group');
const auth = require('../middleware/auth');
const { countTags } = require('../utils/contactTags');
const logActivity = require('../utils/logger');
const { getUserPlanLimits, checkLimit, getGroupCount } = require('../utils/planLimits');

router.use(auth);

// GET all groups
router.get('/', async (req, res) => {
    try {
        const ownerId = req.user.parentUserId || req.user.id;
        // Fetch all defined groups
        const groups = await Group.findAll({
            where: { userId: ownerId },
            order: [['createdAt', 'DESC']],
            raw: true
        });

        // Member counts come from the contacts' tags, counted in the database
        const Contact = require('../models/Contact');
        const tagCounts = Object.fromEntries(
            (await countTags(Contact, ownerId)).map(r => [r.tag, r.total])
        );

        const groupsWithCounts = groups.map(g => ({
            ...g,
            memberCount: tagCounts[g.name] || 0
        }));

        res.json(groupsWithCounts);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// CREATE group
router.post('/', async (req, res) => {
    try {
        const ownerId = req.user.parentUserId || req.user.id;
        const limits = await getUserPlanLimits(ownerId);
        const groupCount = await getGroupCount(ownerId);

        const limitCheck = checkLimit(groupCount, limits.groupLimit);
        if (!limitCheck.allowed) {
            return res.status(403).json({ 
                error: `Plan limit reached: You can only have up to ${limitCheck.limit} Contact Groups.` 
            });
        }

        const { name, description, color } = req.body;
        const group = await Group.create({
            name,
            description,
            color: color || '#3B82F6',
            userId: ownerId
        });

        await logActivity(req, 'Group Created', `Created group "${name}"`);

        res.json(group);
    } catch (err) {
        if (err.name === 'SequelizeUniqueConstraintError') {
            return res.status(400).json({ error: 'Group name already exists' });
        }
        res.status(400).json({ error: err.message });
    }
});

/**
 * Move every contact of an account from tag `from` to tag `to`, keeping its place in the list.
 * A contact that already has `to` just loses `from`. Tag expiry follows the tag.
 */
async function renameContactTag(userId, from, to, transaction) {
    const Contact = require('../models/Contact');
    const [, result] = await Contact.sequelize.query(
        `UPDATE "${Contact.getTableName()}" SET
            "tagExpiry" = CASE
                WHEN "tagExpiry" IS NULL OR ("tagExpiry" -> :from) IS NULL THEN "tagExpiry"
                WHEN :to = ANY("tags") THEN NULLIF("tagExpiry" - :from, '{}'::jsonb)
                ELSE ("tagExpiry" - :from) || jsonb_build_object(:to, "tagExpiry" -> :from)
            END,
            "tags" = CASE WHEN :to = ANY("tags") THEN array_remove("tags", :from) ELSE array_replace("tags", :from, :to) END,
            "updatedAt" = NOW()
          WHERE "userId" = :userId AND :from = ANY("tags")`,
        { replacements: { userId, from, to }, transaction }
    );
    return result?.rowCount || 0;
}

// UPDATE group
router.put('/:id', async (req, res) => {
    try {
        const ownerId = req.user.parentUserId || req.user.id;
        const { name, description, color } = req.body;
        const group = await Group.findOne({ where: { id: req.params.id, userId: ownerId } });

        if (!group) return res.status(404).json({ error: 'Group not found' });

        const oldName = group.name;
        group.name = name || group.name;
        group.description = description !== undefined ? description : group.description;
        group.color = color || group.color;

        // A contact belongs to a group by carrying its name in "tags". Renaming the group used to leave
        // its contacts on the old name, so they dropped out of it (plan bug 5.21). The rename and the
        // contacts move together, in one transaction; any tag expiry moves to the new name too.
        await Group.sequelize.transaction(async (transaction) => {
            await group.save({ transaction });
            if (group.name !== oldName) {
                await renameContactTag(ownerId, oldName, group.name, transaction);
            }
        });

        res.json(group);

        await logActivity(req, 'Group Updated', `Updated group "${group.name}"`);
    } catch (err) {
        res.status(400).json({ error: err.message });
    }
});

// DELETE group
router.delete('/:id', async (req, res) => {
    try {
        const ownerId = req.user.parentUserId || req.user.id;
        const result = await Group.destroy({
            where: { id: req.params.id, userId: ownerId }
        });
        if (!result) return res.status(404).json({ error: 'Group not found' });
        res.json({ message: 'Group deleted' });
        await logActivity(req, 'Group Deleted', `Deleted group ID: ${req.params.id}`);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

module.exports = router;
module.exports.renameContactTag = renameContactTag;
