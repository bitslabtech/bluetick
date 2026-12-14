// Check of the campaign recipient copy (database plan, Phase 5e). READ-ONLY: it only runs SELECTs.
//
// Compares MessageLogs (one row per campaign recipient) with the OutboundMessages ledger:
//   1. recipients whose Meta message id has no ledger row
//   2. recipients whose copied fields differ (retry count and time, button, Meta time, inbox card)
//   3. campaigns where the recipient count differs from the ledger's count (retried rows left out)
//   4. campaigns where the number of recipients per status differs
// Output is campaign ids and counts only: no phone numbers, names or message text.
//
// How to run: Coolify -> the app (server) -> Terminal:
//   node scripts/db-reports/check-message-ledger.js
// "Problems: 0" means the two tables agree.
require('dotenv').config();

const STATUS_SQL = (col) => `CASE upper(${col})
    WHEN 'SENT' THEN 'sent' WHEN 'DELIVERED' THEN 'delivered' WHEN 'READ' THEN 'read' WHEN 'CLICKED' THEN 'clicked'
    WHEN 'RETRY_PENDING' THEN 'retry_pending' WHEN 'FAILED' THEN 'failed' ELSE lower(${col}) END`;

(async () => {
    const { sequelize } = require('../../config/database');
    const q = (sql) => sequelize.query(sql, { type: sequelize.QueryTypes.SELECT });
    const problems = [];
    const list = (rows, key = 'campaignId') => rows.slice(0, 20).map((r) => `${r[key]} (${r.n})`).join(', ') + (rows.length > 20 ? `, and ${rows.length - 20} more` : '');

    const [{ n: total }] = await q(`SELECT COUNT(*)::int AS n FROM "MessageLogs"`);
    const [{ n: withId }] = await q(`SELECT COUNT(*)::int AS n FROM "MessageLogs" WHERE "messageId" IS NOT NULL`);

    // 1. recipients with a Meta message id but no ledger row
    const noRow = await q(`SELECT ml."campaignId", COUNT(*)::int AS n FROM "MessageLogs" ml
        WHERE ml."messageId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "OutboundMessages" o WHERE o."wamid" = ml."messageId")
        GROUP BY ml."campaignId" ORDER BY n DESC`);
    if (noRow.length) problems.push(`recipients without a ledger row: ${list(noRow)}`);

    // 2. copied fields that differ
    const diff = await q(`SELECT ml."campaignId", COUNT(*)::int AS n FROM "MessageLogs" ml JOIN "OutboundMessages" o ON o."wamid" = ml."messageId"
        WHERE o."retryCount" IS DISTINCT FROM ml."retryCount" OR o."retryAfter" IS DISTINCT FROM ml."retryAfter"
           OR o."clickedButton" IS DISTINCT FROM ml."clickedButton" OR o."metaTimestamp" IS DISTINCT FROM ml."metaTimestamp"
           OR o."inboxPayload" IS DISTINCT FROM ml."inboxPayload"
        GROUP BY ml."campaignId" ORDER BY n DESC`);
    if (diff.length) problems.push(`recipients whose copied fields differ: ${list(diff)}`);

    // 3. recipient counts per campaign (the ledger keeps one row per attempt; retried rows are superseded)
    const counts = await q(`SELECT c."campaignId", c.logs, COALESCE(l.rows, 0) AS ledger FROM
        (SELECT "campaignId", COUNT(*)::int AS logs FROM "MessageLogs" GROUP BY "campaignId") c
        LEFT JOIN (SELECT "campaignId", COUNT(*)::int AS rows FROM "OutboundMessages"
                    WHERE "campaignId" IS NOT NULL AND status <> 'retried' AND "deletedAt" IS NULL GROUP BY "campaignId") l
          ON l."campaignId" = c."campaignId"
        WHERE c.logs <> COALESCE(l.rows, 0)`);
    if (counts.length) problems.push(`campaigns whose recipient count differs: ${counts.slice(0, 20).map((r) => `${r.campaignId} (${r.logs} vs ${r.ledger})`).join(', ')}${counts.length > 20 ? `, and ${counts.length - 20} more` : ''}`);

    // 4. recipients per status
    const status = await q(`SELECT x."campaignId", COUNT(*)::int AS n FROM (
        SELECT "campaignId", ${STATUS_SQL('"status"')} AS s, COUNT(*) AS k FROM "MessageLogs" GROUP BY 1, 2) x
        LEFT JOIN (SELECT "campaignId", status AS s, COUNT(*) AS k FROM "OutboundMessages"
                    WHERE "campaignId" IS NOT NULL AND status <> 'retried' AND "deletedAt" IS NULL GROUP BY 1, 2) y
          ON y."campaignId" = x."campaignId" AND y.s = x.s
        WHERE y.k IS DISTINCT FROM x.k GROUP BY x."campaignId" ORDER BY n DESC`);
    if (status.length) problems.push(`campaigns whose status counts differ: ${list(status)}`);

    console.log(`MessageLogs rows: ${total} (${withId} with a Meta message id)`);
    console.log(`Problems: ${problems.length}`);
    problems.forEach((p) => console.log(' - ' + p));
    await sequelize.close();
    process.exit(problems.length ? 1 : 0);
})().catch((e) => { console.error(e.message); process.exit(2); });
