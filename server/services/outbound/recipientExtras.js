// Campaign recipient fields on the ledger row (Phase 5e).
//
// A campaign recipient is a row in OutboundMessages; these fields live on that row:
//   inboxPayload, retryCount, retryAfter, clickedButton, metaTimestamp (and clicks, the press history)
// A write problem never fails the send, the webhook or the retry that triggered it: it is logged.

const FIELDS = ['inboxPayload', 'retryCount', 'retryAfter', 'clickedButton', 'metaTimestamp'];

/**
 * Write recipient fields on a ledger row.
 * @param {{outboundId?: string, wamid?: string}} target  the row, by id (preferred) or by Meta message id
 * @param {object} patch  any of FIELDS
 * @returns {Promise<number>} rows changed (0 when the row does not exist yet or nothing was given)
 */
async function mirror(target, patch) {
    try {
        const OutboundMessage = require('../../models/OutboundMessage');
        const values = {};
        for (const f of FIELDS) if (patch && patch[f] !== undefined) values[f] = patch[f];
        if (!Object.keys(values).length) return 0;
        const where = target?.outboundId ? { id: target.outboundId } : (target?.wamid ? { wamid: target.wamid } : null);
        if (!where) return 0;
        const [n] = await OutboundMessage.update(values, { where, paranoid: false, silent: true });
        return n;
    } catch (err) {
        console.error('[OUTBOUND] Could not copy recipient fields to the ledger row -', err.message);
        return 0;
    }
}

const MAX_CLICKS = 100; // a customer cannot grow one row without limit

/**
 * A customer pressed a quick-reply button on a campaign message: keep the press in the row's history and make it
 * the latest one. One statement, so two presses arriving together are both kept. Only campaign messages keep
 * presses. Returns true when a campaign message was found.
 */
async function addClick(wamid, button, at = new Date()) {
    if (!wamid || !button) return false;
    try {
        const sequelize = require('../../config/database').sequelize;
        const entry = JSON.stringify([{ b: String(button).slice(0, 255), at: new Date(at).toISOString() }]);
        const [, meta] = await sequelize.query(
            `UPDATE "OutboundMessages"
                SET "clicks" = CASE WHEN COALESCE(jsonb_array_length("clicks"), 0) < ${MAX_CLICKS}
                                    THEN COALESCE("clicks", '[]'::jsonb) || CAST(:entry AS jsonb) ELSE "clicks" END,
                    "clickedButton" = :button, "updatedAt" = NOW()
              WHERE "wamid" = :wamid AND "campaignId" IS NOT NULL`,
            { replacements: { entry, button: String(button).slice(0, 255), wamid } });
        return (meta && (meta.rowCount ?? 0)) > 0;
    } catch (err) {
        console.error('[OUTBOUND] Could not save the pressed button -', err.message);
        return false;
    }
}

module.exports = { addClick, FIELDS, mirror };
