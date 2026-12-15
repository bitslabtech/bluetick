/**
 * Usage figures for the quota alerts in the expiry & quota job (utils/scheduler.js), for many accounts at once
 * (plan section 4, Phase 3). Before 13 Dec 2026 the job ran 8 counts and a storage sum per active account,
 * one account at a time, every 10 minutes. Now: one grouped query per table for all the accounts.
 *
 * The figures are exactly the ones the job counted before:
 *  - messages: campaign messages in the outbound ledger created this month (startOfMonth..endOfMonth) that did not fail;
 *  - contacts, templates, quick replies, labels (tags), groups, flows: rows owned by the account;
 *  - team members: users whose parentUserId is the account, not deleted;
 *  - storage: bytes of store and vCard files (utils/mediaQuota.js).
 */
const { Op, fn, col } = require('sequelize');

const FIELDS = ['messages', 'contacts', 'templates', 'quickReplies', 'tags', 'groups', 'teamMembers', 'flows', 'storageBytes'];

/**
 * @param {string[]} userIds
 * @param {{ startOfMonth: Date, endOfMonth: Date }} range  the same month window the job used
 * @returns {Promise<Map<string, Record<string, number>>>}  every id present, missing figures 0
 */
async function quotaUsageFor(userIds, { startOfMonth, endOfMonth }) {
    const usage = new Map();
    const ids = [...new Set((userIds || []).filter(Boolean).map(String))];
    for (const id of ids) usage.set(id, Object.fromEntries(FIELDS.map((f) => [f, 0])));
    if (!ids.length) return usage;

    const OutboundMessage = require('../models/OutboundMessage');
    const Contact = require('../models/Contact');
    const Template = require('../models/Template');
    const QuickReply = require('../models/QuickReply');
    const Label = require('../models/Label');
    const Group = require('../models/Group');
    const Flow = require('../models/Flow');
    const User = require('../models/User');
    const MediaFile = require('../models/MediaFile');
    const { RESTRICTED_SOURCES } = require('./mediaQuota');

    const put = (field, rows, key = 'userId', value = 'n') => {
        for (const r of rows) {
            const u = usage.get(String(r[key]));
            if (u) u[field] = Number(r[value] || 0);
        }
    };
    const countByOwner = (Model) => Model.findAll({
        attributes: ['userId', [fn('COUNT', col('id')), 'n']],
        where: { userId: { [Op.in]: ids } },
        group: ['userId'],
        raw: true,
    });

    // Campaign messages sent this month that did not fail, from the outbound ledger (Phase 5e.2). A message
    // sent again after a frequency-cap failure counts once: the superseded attempt is 'retried'.
    put('messages', await OutboundMessage.findAll({
        attributes: ['ownerId', [fn('COUNT', col('id')), 'n']],
        where: {
            ownerId: { [Op.in]: ids },
            source: { [Op.in]: ['campaign', 'campaign_retry'] },
            createdAt: { [Op.between]: [startOfMonth, endOfMonth] },
            status: { [Op.notIn]: ['failed', 'retried', 'queued'] },
        },
        group: ['ownerId'],
        raw: true,
    }), 'ownerId');
    put('contacts', await countByOwner(Contact));
    put('templates', await countByOwner(Template));
    put('quickReplies', await countByOwner(QuickReply));
    put('tags', await countByOwner(Label));
    put('groups', await countByOwner(Group));
    put('flows', await countByOwner(Flow));
    put('teamMembers', await User.findAll({
        attributes: ['parentUserId', [fn('COUNT', col('id')), 'n']],
        where: { parentUserId: { [Op.in]: ids }, status: { [Op.ne]: 'deleted' } },
        group: ['parentUserId'],
        raw: true,
    }), 'parentUserId');
    put('storageBytes', await MediaFile.findAll({
        attributes: ['userId', [fn('SUM', col('sizeBytes')), 'n']],
        where: { userId: { [Op.in]: ids }, source: { [Op.in]: RESTRICTED_SOURCES } },
        group: ['userId'],
        raw: true,
    }));
    return usage;
}

module.exports = { quotaUsageFor, FIELDS };
