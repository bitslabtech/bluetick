// Check for Phase 5.2 release 1 (migration 0017): the label link rows must equal the JSON label copies.
// READ-ONLY: it only runs SELECTs. Output is counts only: no names, ids or labels.
//
// Per table (contacts, conversations):
//   rows with labels     rows whose "labels" JSON has at least one entry
//   entries              all entries in those lists
//   left out             entries that are not a real label of the same account (fallback badges, old {label, color}
//                        shape, another account's label); these are not copied on purpose
//   links                link rows
//   missing / extra      links the JSON says should exist but do not, and links the JSON no longer has
//   order differs        links whose position is not the entry's place in the list
//   triggers             the two mirror triggers (insert, update) must both be there
// "Differences: 0" means the links match. Run after deploy and again a day later.
//
// How to run: Coolify -> the app (server) -> Terminal:
//   node scripts/db-reports/check-label-links.js
require('dotenv').config();

const { TABLES, validLinks } = require('../../migrations/0017-label-link-tables');

async function checkLabelLinks(sequelize) {
    const q = (sql) => sequelize.query(sql, { type: sequelize.QueryTypes.SELECT });
    const results = [];
    for (const [link, owner, key] of TABLES) {
        const [entries] = await q(`
            SELECT COUNT(DISTINCT o."id")::int AS "rowsWithLabels", COUNT(*)::int AS entries
              FROM "${owner}" o
             CROSS JOIN LATERAL json_array_elements(
                   CASE WHEN json_typeof(o."labels") = 'array' THEN o."labels" ELSE '[]'::json END) AS e(v)`);
        const [valid] = await q(`
            SELECT COUNT(*)::int AS n FROM "${owner}" o
             CROSS JOIN LATERAL json_array_elements(
                   CASE WHEN json_typeof(o."labels") = 'array' THEN o."labels" ELSE '[]'::json END) AS e(v)
              JOIN "Labels" l ON json_typeof(e.v) = 'object' AND l."id"::text = e.v->>'id' AND l."userId" = o."userId"`);
        const [cmp] = await q(`
            WITH want AS (SELECT o."id" AS "ownerId", v."labelId", v."position"
                            FROM "${owner}" o CROSS JOIN LATERAL (${validLinks('o')}) v),
                 have AS (SELECT "${key}" AS "ownerId", "labelId", "position" FROM "${link}")
            SELECT (SELECT COUNT(*)::int FROM have) AS links,
                   (SELECT COUNT(*)::int FROM want w WHERE NOT EXISTS
                       (SELECT 1 FROM have h WHERE h."ownerId" = w."ownerId" AND h."labelId" = w."labelId")) AS missing,
                   (SELECT COUNT(*)::int FROM have h WHERE NOT EXISTS
                       (SELECT 1 FROM want w WHERE w."ownerId" = h."ownerId" AND w."labelId" = h."labelId")) AS extra,
                   (SELECT COUNT(*)::int FROM have h JOIN want w ON w."ownerId" = h."ownerId" AND w."labelId" = h."labelId"
                     WHERE w."position" <> h."position") AS "orderDiffers"`);
        const [trig] = await q(`
            SELECT COUNT(*)::int AS n FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid
             WHERE c.relname = '${owner}' AND NOT t.tgisinternal
               AND t.tgname IN ('mirror_${owner.toLowerCase()}_labels_insert', 'mirror_${owner.toLowerCase()}_labels_update')`);
        results.push({
            table: owner,
            rowsWithLabels: entries.rowsWithLabels,
            entries: entries.entries,
            leftOut: entries.entries - valid.n,
            links: cmp.links,
            missing: cmp.missing,
            extra: cmp.extra,
            orderDiffers: cmp.orderDiffers,
            triggers: trig.n,
        });
    }
    const differences = results.reduce((n, r) => n + r.missing + r.extra + r.orderDiffers + (2 - r.triggers), 0);
    return { results, differences };
}

module.exports = { checkLabelLinks };

if (require.main === module) {
    (async () => {
        const { sequelize } = require('../../config/database');
        const { results, differences } = await checkLabelLinks(sequelize);
        console.log('table           rows with labels  entries  left out   links  missing  extra  order differs  triggers');
        for (const r of results) {
            console.log(`${r.table.padEnd(15)} ${String(r.rowsWithLabels).padStart(16)} ${String(r.entries).padStart(8)} ${String(r.leftOut).padStart(9)} ${String(r.links).padStart(7)} ${String(r.missing).padStart(8)} ${String(r.extra).padStart(6)} ${String(r.orderDiffers).padStart(14)} ${String(r.triggers).padStart(9)}/2`);
        }
        console.log('');
        console.log(`Differences: ${differences}`);
        await sequelize.close();
    })().catch((err) => { console.error('Check failed:', err.message); process.exit(1); });
}
