#!/usr/bin/env node
// Read-only check for database plan 5g (migrations 0018 and 0020): the invoice counter and roadmap votes.
//
//   node scripts/db-reports/check-5g.js
//
// Invoice counter: the next number in InvoiceCounters, the invoice number it gives with today's format, whether
// that number is already on an invoice (it would be skipped), and that the old copy in the settings is gone.
// Roadmap: per item, votes in RoadmapVotes against "upvotes", and that the old "voters" column is gone.
// "Differences" should be 0.
require('dotenv').config();
const { sequelize } = require('../../config/database');
const { formatInvoiceNumber } = require('../../utils/invoiceNumber');

async function check5g(db = sequelize) {
    const out = { differences: 0 };

    const [[counter]] = await db.query(`SELECT "nextValue" FROM "InvoiceCounters" WHERE "name" = 'invoice'`);
    const [[cfg]] = await db.query(`SELECT "settings"->'invoiceConfig' AS ic FROM "SystemConfigs" WHERE "id" = 1`);
    const ic = (cfg && cfg.ic && typeof cfg.ic === 'object') ? cfg.ic : {};
    const next = counter ? counter.nextValue : null;
    const nextNumber = next != null ? formatInvoiceNumber(ic, next) : null;
    const [used] = nextNumber
        ? await db.query(`SELECT 1 FROM "Invoices" WHERE "invoiceNumber" = :n LIMIT 1`, { replacements: { n: nextNumber } })
        : [[]];
    const [[inv]] = await db.query(`SELECT COUNT(*)::int AS n, MAX("createdAt") AS last FROM "Invoices"`);
    const oldCopy = ic.currentInvoiceSequence !== undefined;
    out.invoice = { counter: next, nextNumber, nextNumberUsed: used.length > 0, invoices: inv.n, lastInvoiceAt: inv.last, oldCopy };
    if (next == null) out.differences++;
    if (used.length) out.differences++;
    if (oldCopy) out.differences++;

    const [[col]] = await db.query(`SELECT COUNT(*)::int AS n FROM information_schema.columns
                                     WHERE table_name = 'RoadmapItems' AND column_name = 'voters'`);
    out.votersColumn = col.n > 0;
    if (out.votersColumn) out.differences++;
    const [items] = await db.query(`
        SELECT r."title", r."upvotes", (SELECT COUNT(*)::int FROM "RoadmapVotes" v WHERE v."itemId" = r."id") AS votes
          FROM "RoadmapItems" r ORDER BY r."createdAt"`);
    out.roadmap = items.map(r => {
        if (Number(r.upvotes) !== r.votes) out.differences++;
        return { title: String(r.title).slice(0, 40), votes: r.votes, upvotes: r.upvotes };
    });
    return out;
}

if (require.main === module) {
    check5g().then(r => {
        const i = r.invoice;
        console.log('Invoice counter');
        console.log(`  next number (table)      ${i.counter ?? 'MISSING'}`);
        console.log(`  next invoice gets        ${i.nextNumber ?? '-'}${i.nextNumberUsed ? '   ALREADY USED (will be skipped)' : ''}`);
        console.log(`  invoices so far          ${i.invoices}${i.lastInvoiceAt ? `, last ${new Date(i.lastInvoiceAt).toISOString()}` : ''}`);
        console.log(`  old copy in settings     ${i.oldCopy ? 'STILL THERE' : 'gone'}`);
        console.log('');
        console.log(`Roadmap items (old "voters" column ${r.votersColumn ? 'STILL THERE' : 'gone'})`);
        console.log('  ' + 'item'.padEnd(42) + 'votes'.padStart(6) + 'upvotes'.padStart(9));
        for (const x of r.roadmap) console.log('  ' + x.title.padEnd(42) + String(x.votes).padStart(6) + String(x.upvotes).padStart(9));
        if (!r.roadmap.length) console.log('  (none)');
        console.log('');
        console.log(`Differences: ${r.differences}`);
        return sequelize.close();
    }).catch(err => { console.error(err.message); process.exit(1); });
}

module.exports = { check5g };
