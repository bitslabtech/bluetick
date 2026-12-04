/**
 * Daily reconciliation.
 *  1. Rebuild every plan allowance counter for this month and last month from the ledger, so a
 *     crash between "reserve" and "save" can never leave a counter wrong for more than a day.
 *  2. For each account, compare Meta's delivered volume (pricing_analytics snapshot, WaUsageDaily)
 *     with the ledger's delivered count over the last 3 full days, using the same hours as Meta's days
 *     (they need not start at UTC midnight). A gap means
 *     status webhooks were lost or something sent outside the gateway; it is written to the
 *     superadmin activity log.
 */
const { QueryTypes, Op } = require('sequelize');
const { sequelize } = require('../../config/database');
const allowance = require('./allowance');

const GAP_MIN = 10;      // ignore tiny differences
const GAP_RATIO = 0.03;  // and anything under 3%

async function run() {
    // 1. Counters (all periods touched in the last ~2 months)
    const now = new Date();
    const thisPeriod = now.toISOString().slice(0, 7);
    const prev = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1)).toISOString().slice(0, 7);
    await allowance.recountAll(thisPeriod);
    await allowance.recountAll(prev);

    // 2. Meta vs ledger, last 3 full days. Meta's figures are for the connected account and number only,
    //    and its days start at its own hour, so the ledger is counted over exactly those hours.
    const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    const start = new Date(end.getTime() - 3 * 86400000);
    const fromDay = start.toISOString().slice(0, 10);
    const toDay = new Date(end.getTime() - 86400000).toISOString().slice(0, 10);

    const WaUsageDaily = require('../../models/WaUsageDaily');
    const { metaDayOffsetMs } = require('../../utils/waUsage');
    const metaRows = await WaUsageDaily.findAll({
        where: { date: { [Op.between]: [fromDay, toDay] } },
        attributes: ['userId', 'date', 'volume', 'periodStart'], raw: true
    });
    const byOwner = new Map();
    for (const r of metaRows) {
        const list = byOwner.get(r.userId) || [];
        list.push(r);
        byOwner.set(r.userId, list);
    }
    const rows = [];
    for (const [owner, list] of byOwner) {
        const offset = metaDayOffsetMs(list);
        const [c] = await sequelize.query(`
            SELECT COUNT(*) FILTER (WHERE "source" <> 'external')::int AS ours,
                   COUNT(*) FILTER (WHERE "source" = 'external')::int AS outside
              FROM "OutboundMessages"
             WHERE "ownerId" = :owner AND "deliveredAt" >= :ws AND "deliveredAt" < :we`,
            { replacements: { owner, ws: new Date(start.getTime() + offset), we: new Date(end.getTime() + offset) }, type: QueryTypes.SELECT });
        rows.push({ owner, meta: list.reduce((t, r) => t + Number(r.volume), 0), ours: c?.ours || 0, outside: c?.outside || 0 });
    }

    const ActivityLog = require('../../models/ActivityLog');
    let flagged = 0;
    for (const r of rows) {
        const gap = r.meta - r.ours - r.outside;
        if (Math.abs(gap) < Math.max(GAP_MIN, r.meta * GAP_RATIO)) continue;
        flagged++;
        await ActivityLog.create({
            userId: r.owner,
            action: 'Message count gap',
            details: `${fromDay} to ${toDay}: Meta delivered ${r.meta}, Onedash recorded ${r.ours} (+${r.outside} sent outside Onedash). Gap ${gap}. ` +
                `Check the webhook URL for this account and the "WhatsApp Usage Check" tab.`
        }).catch(() => {});
    }
    console.log(`[OUTBOUND] Reconcile done: ${rows.length} accounts compared, ${flagged} flagged.`);
    return { compared: rows.length, flagged };
}

module.exports = { run };
