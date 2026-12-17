#!/usr/bin/env node
// Read-only check for labels (shown as "Tags" in the app) after release 3 (migration 0021): the link tables
// ContactLabels / ConversationLabels are the only copy.
//
//   node scripts/db-reports/check-label-links.js
//
// Per table: owners with at least one label, links, links whose label belongs to another account (must be 0),
// owners whose list has the same position twice (must be 0), and that the old JSON "labels" column and its
// mirror triggers are gone. "Differences" should be 0.
require('dotenv').config();
const { sequelize } = require('../../config/database');

const TABLES = [['ContactLabels', 'Contacts', 'contactId'], ['ConversationLabels', 'Conversations', 'conversationId']];

async function checkLabelLinks(db = sequelize) {
    const results = [];
    let differences = 0;
    for (const [link, owner, key] of TABLES) {
        const one = async (sql) => (await db.query(sql))[0][0];
        const counts = await one(`SELECT COUNT(DISTINCT "${key}")::int AS owners, COUNT(*)::int AS links FROM "${link}"`);
        const foreign = await one(`
            SELECT COUNT(*)::int AS n FROM "${link}" k
              JOIN "${owner}" o ON o."id" = k."${key}" JOIN "Labels" l ON l."id" = k."labelId"
             WHERE o."userId" IS DISTINCT FROM l."userId"`);
        const dupPos = await one(`
            SELECT COUNT(*)::int AS n FROM (SELECT 1 FROM "${link}" GROUP BY "${key}", "position" HAVING COUNT(*) > 1) d`);
        const column = await one(`SELECT COUNT(*)::int AS n FROM information_schema.columns
                                   WHERE table_name = '${owner}' AND column_name = 'labels'`);
        const triggers = await one(`SELECT COUNT(*)::int AS n FROM pg_trigger
                                     WHERE NOT tgisinternal AND tgname LIKE 'mirror_${owner.toLowerCase()}_labels%'`);
        const r = { table: owner, owners: counts.owners, links: counts.links, otherAccount: foreign.n,
            samePosition: dupPos.n, oldColumn: column.n > 0, oldTriggers: triggers.n };
        differences += r.otherAccount + r.samePosition + (r.oldColumn ? 1 : 0) + r.oldTriggers;
        results.push(r);
    }
    return { results, differences };
}

if (require.main === module) {
    checkLabelLinks().then(({ results, differences }) => {
        console.log('table           owners with tags   links  other account  same position  old column  old triggers');
        for (const r of results) {
            console.log(r.table.padEnd(16) + String(r.owners).padStart(16) + String(r.links).padStart(8)
                + String(r.otherAccount).padStart(15) + String(r.samePosition).padStart(15)
                + (r.oldColumn ? 'STILL THERE' : 'gone').padStart(12) + String(r.oldTriggers).padStart(14));
        }
        console.log('');
        console.log(`Differences: ${differences}`);
        return sequelize.close();
    }).catch(err => { console.error(err.message); process.exit(1); });
}

module.exports = { checkLabelLinks };
