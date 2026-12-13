/**
 * Storage used against the plan's media limit (plan bug 5.13).
 *
 * Only store and vCard files count toward the limit. The amount used is the live sum of those files'
 * sizes, the same figure the Media page shows. The old Users.mediaStorageUsed counter only ever went up
 * (deleting a file never lowered it), so the upload check and the quota alert used a number that grew
 * for ever: accounts were blocked from uploading after deleting files.
 */
const { Op, fn, col } = require('sequelize');

const RESTRICTED_SOURCES = ['wastore', 'vcard'];

async function quotaBytesUsed(userId) {
    const MediaFile = require('../models/MediaFile');
    const row = await MediaFile.findOne({
        where: { userId, source: { [Op.in]: RESTRICTED_SOURCES } },
        attributes: [[fn('SUM', col('sizeBytes')), 'total']],
        raw: true
    });
    return Number(row?.total || 0);
}

module.exports = { RESTRICTED_SOURCES, quotaBytesUsed };
