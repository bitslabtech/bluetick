// One WhatsApp number belongs to one OneDash account. Two accounts on the same number would both show
// its full usage and spend, and Meta's webhooks for it would reach only one of them.

const NUMBER_IN_USE = 'This WhatsApp number is already connected to another OneDash account. ' +
    'Disconnect it from that account first, or contact support.';

/** The id of another account that has this phone number connected (with a token), or null. */
async function otherAccountUsingNumber(phoneNumberId, ownerId) {
    // The account table holds a row only for a number with a token (Phase 5a)
    return require('../services/whatsappAccounts').otherOwnerOfNumber(phoneNumberId, ownerId);
}

module.exports = { otherAccountUsingNumber, NUMBER_IN_USE };
