#!/usr/bin/env node
// Read-only check for database plan 5g release 1 (migration 0018): the invoice counter and roadmap votes tables
// against the JSON copies the old code used.
//
//   node scripts/db-reports/check-5g.js
//
// Invoice counter: the table's next number, the JSON copy (settings.invoiceConfig.currentInvoiceSequence), the
// invoice number it gives with today's format, and whether that number is already on an invoice (it would be
// skipped). Roadmap: per item, votes in the table, ids in "voters" (existing users only), "upvotes". "Differences" counts copies that
// do not match; 0 is the expected answer.
require('dotenv').config();
const { sequelize } = require('../../config/database');
const { formatInvoiceNumber } = require('../../utils/invoiceNumber');

async function check5g(db = sequelize) {
    const out = { differences: 0 };

    const [[counter]] = await db.query(`SELECT "nextValue" FROM "InvoiceCounters" WHERE "name" = 'invoice'`);
    const [[cfg]] = await db.query(`SELECT "settings"->'invoiceConfig' AS ic FROM "SystemConfigs" WHERE "id" = 1`);
    const ic = (cfg && cfg.ic && typeof cfg.ic === 'object') ? cfg.ic : {};
    const jsonCopy = ic.currentInvoiceSequence ?? null;
    const next = counter ? counter.nextValue : null;
    const nextNumber = next != null ? formatInvoiceNumber(ic, next) : null;
    const [used] = nextNumber
        ? await db.query(`SELECT 1 FROM "Invoices" WHERE "invoiceNumber" = :n LIMIT 1`, { replacements: { n: nextNumber } })
        : [[]];
    const [[inv]] = await db.query(`SELECT COUNT(*)::int AS n, MAX("createdAt") AS last FROM "Invoices"`);
    out.invoice = { counter: next, jsonCopy, nextNumber, nextNumberUsed: used.length > 0, invoices: inv.n, lastInvoiceAt: inv.last };
    if (next == null) out.differences++;
    if (next != null && Number(jsonCopy) !== next) out.differences++;
    if (used.length) out.differences++;

    const [items] = await db.query(`
        SELECT r."id", r."title", r."upvotes",
               COALESCE((SELECT json_agg(DISTINCT u."id"::text)
                           FROM json_array_elements_text(CASE WHEN json_typeof(r."voters") = 'array' THEN r."voters" ELSE '[]'::json END) e(txt)
                           JOIN "Users" u ON u."id"::text = e.txt), '[]'::json) AS voters,
               COALESCE((SELECT json_agg(v."userId"::text) FROM "RoadmapVotes" v WHERE v."itemId" = r."id"), '[]'::json) AS votes
          FROM "RoadmapItems" r ORDER BY r."createdAt"`);
    out.roadmap = items.map(r => {
        const votes = new Set(r.votes);
        const voters = new Set((r.voters || []).map(String));
        const missing = [...voters].filter(id => !votes.has(id)).length;   // in JSON, not in the table
        const extra = [...votes].filter(id => !voters.has(id)).length;     // in the table, not in JSON
        const upvotesOff = Number(r.upvotes) !== votes.size;
        if (missing || extra || upvotesOff) out.differences++;
        return { title: String(r.title).slice(0, 40), votes: votes.size, voters: voters.size, upvotes: r.upvotes, missing, extra };
    });
    return out;
}

if (require.main === module) {
    check5g().then(r => {
        const i = r.invoice;
        console.log('Invoice counter');
        console.log(`  next number (table)      ${i.counter ?? 'MISSING'}`);
        console.log(`  JSON copy                ${i.jsonCopy ?? '-'}`);
        console.log(`  next invoice gets        ${i.nextNumber ?? '-'}${i.nextNumberUsed ? '   ALREADY USED (will be skipped)' : ''}`);
        console.log(`  invoices so far          ${i.invoices}${i.lastInvoiceAt ? `, last ${new Date(i.lastInvoiceAt).toISOString()}` : ''}`);
        console.log('');
        console.log('Roadmap items');
        console.log('  ' + 'item'.padEnd(42) + 'votes'.padStart(6) + 'voters'.padStart(8) + 'upvotes'.padStart(9) + 'missing'.padStart(9) + 'extra'.padStart(7));
        for (const x of r.roadmap) {
            console.log('  ' + x.title.padEnd(42) + String(x.votes).padStart(6) + String(x.voters).padStart(8)
                + String(x.upvotes).padStart(9) + String(x.missing).padStart(9) + String(x.extra).padStart(7));
        }
        if (!r.roadmap.length) console.log('  (none)');
        console.log('');
        console.log(`Differences: ${r.differences}`);
        return sequelize.close();
    }).catch(err => { console.error(err.message); process.exit(1); });
}

module.exports = { check5g };
