// One WhatsApp number belongs to one OneDash account. Two accounts on the same number would both show
// its full usage and spend, and Meta's webhooks for it would reach only one of them.
const { Op } = require('sequelize');

const NUMBER_IN_USE = 'This WhatsApp number is already connected to another OneDash account. ' +
    'Disconnect it from that account first, or contact support.';

/** The id of another account that has this phone number connected (with a token), or null. */
async function otherAccountUsingNumber(phoneNumberId, ownerId) {
    const id = String(phoneNumberId || '').trim();
    if (!id) return null;
    const Settings = require('../models/Settings');
    const User = require('../models/User');
    const s = await Settings.findOne({
        where: { metaPhoneNumberId: id, userId: { [Op.ne]: ownerId }, metaAccessToken: { [Op.and]: [{ [Op.ne]: null }, { [Op.ne]: '' }] } },
        attributes: ['userId']
    });
    if (s) return s.userId;
    const u = await User.findOne({
        where: { metaPhoneNumberId: id, id: { [Op.ne]: ownerId }, fbAccessToken: { [Op.ne]: null } },
        attributes: ['id']
    });
    return u ? u.id : null;
}

module.exports = { otherAccountUsingNumber, NUMBER_IN_USE };
