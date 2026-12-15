/**
 * A campaign's recipients, read from the outbound ledger (Phase 5e.2). Before, each recipient was a second
 * row in MessageLogs; the ledger row carries the same facts (status, phone, wamid, error, retry fields,
 * clicked button, Meta time), so the campaign pages, retargeting and resume read it directly.
 *
 * toRecipient() gives a ledger row the shape a MessageLog row had, so the API replies and the web app do
 * not change: upper-case status, `phone`, `messageId`, `error`.
 *
 * Differences from MessageLogs, on purpose:
 *  - a retried message (131049 frequency cap) is one recipient: the superseded attempt has the status
 *    'retried' and is left out of lists (the live feed sends it once, so open pages can drop it);
 *  - 'queued' rows (the send is still in flight) are not recipients yet, as before: MessageLogs got its row
 *    only after Meta answered;
 *  - a reply or button tap marks the message read (the ledger's rule), where MessageLogs stayed 'delivered';
 *  - the failure text is the ledger's one wording (services/outbound/errors.js).
 */
const { Op } = require('sequelize');

const HIDDEN_FROM_LIST = ['retried', 'queued'];

/** Every button the customer pressed, in order: [{ button, at }]. Rows from before migration 0011 have only the latest. */
function pressesOf(r) {
    if (Array.isArray(r.clicks) && r.clicks.length) {
        return r.clicks.filter((c) => c && c.b).map((c) => ({ button: String(c.b), at: c.at || null }));
    }
    return r.clickedButton ? [{ button: String(r.clickedButton), at: r.clickedAt || null }] : [];
}

function toRecipient(row) {
    const r = row.toJSON ? row.toJSON() : row;
    const status = String(r.status || '').toLowerCase();
    const code = r.errorCode === null || r.errorCode === undefined || r.errorCode === '' ? NaN : Number(r.errorCode);
    return {
        id: r.id,
        messageId: r.wamid || null,
        status: status === 'queued' ? 'PENDING' : status.toUpperCase(),
        phone: r.toPhone,
        contactId: r.contactId || null,
        campaignId: r.campaignId,
        error: r.errorReason || null,
        metaTimestamp: r.metaTimestamp ?? null,
        clickedButton: r.clickedButton || null,   // the latest press
        clickedButtons: pressesOf(r),             // all presses, in order
        retryCount: r.retryCount || 0,
        retryAfter: r.retryAfter || null,
        errorCode: Number.isFinite(code) ? code : null,
        createdAt: r.createdAt,
        updatedAt: r.updatedAt,
    };
}

const model = () => require('../../models/OutboundMessage');

/** One page of a campaign's recipients, newest first: { count, rows } (rows in the MessageLog shape). */
async function listPage(campaignId, { limit, offset }) {
    const { count, rows } = await model().findAndCountAll({
        where: { campaignId, status: { [Op.notIn]: HIDDEN_FROM_LIST } },
        order: [['createdAt', 'DESC']],
        limit, offset,
    });
    return { count, rows: rows.map(toRecipient) };
}

/**
 * Recipients changed after `since`, newest first, for the live feed. Superseded attempts come with the
 * status 'RETRIED' so a page that still shows the old row can remove it. `limit` + 1 rows are fetched by
 * the caller's choice of limit, to detect "too many changed".
 */
async function changedSince(campaignId, since, limit) {
    const rows = await model().findAll({
        where: { campaignId, status: { [Op.ne]: 'queued' }, updatedAt: { [Op.gt]: since } },
        order: [['createdAt', 'DESC']],
        limit,
    });
    return rows.map(toRecipient);
}

/**
 * Who a retarget sends to: the contacts and bare phones of the campaign's recipients with one status
 * ('ALL' = every recipient), optionally only the ticked rows (ids from the recipient list).
 */
async function forRetarget(campaignId, status, ids) {
    const where = { campaignId, status: { [Op.notIn]: HIDDEN_FROM_LIST } };
    if (status !== 'ALL') where.status = String(status).toLowerCase();
    if (Array.isArray(ids)) where.id = { [Op.in]: ids };
    const rows = await model().findAll({ where, attributes: ['contactId', 'toPhone'] });
    return rows.map((r) => ({ contactId: r.contactId, phone: r.toPhone }));
}

/** Phone numbers (digits only) a campaign already has a message for, so a resumed send skips them. */
async function sentPhones(campaignId) {
    const rows = await model().findAll({ where: { campaignId }, attributes: ['toPhone'], raw: true });
    return new Set(rows.map((r) => String(r.toPhone || '')).filter(Boolean));
}

/** How many messages of each campaign count as sent (not failed, not waiting for a retry), by campaign id. */
async function countedByCampaign(campaignIds) {
    if (!campaignIds.length) return {};
    const { fn, col } = require('sequelize');
    const rows = await model().findAll({
        where: { campaignId: { [Op.in]: campaignIds }, status: { [Op.in]: ['sent', 'delivered', 'read', 'clicked'] } },
        attributes: ['campaignId', [fn('COUNT', col('id')), 'count']],
        group: ['campaignId'], raw: true,
    });
    return Object.fromEntries(rows.map((r) => [r.campaignId, parseInt(r.count, 10)]));
}

module.exports = { toRecipient, listPage, changedSince, forRetarget, sentPhones, countedByCampaign, HIDDEN_FROM_LIST };
