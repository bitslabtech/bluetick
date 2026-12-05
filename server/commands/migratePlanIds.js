#!/usr/bin/env node
/**
 * Plan-ids dry run (READ ONLY): report how accounts, orders, coupons and
 * notifications reference subscription plans by name, and which references do
 * not match any plan in the Plans table ("orphans").
 *
 * This command writes NOTHING and changes no schema. It is the first step of the
 * plan-ids migration (see the plan-ids audit): review this report, decide what to
 * do with each orphan, then the --apply stage (added later) fills in plan ids.
 *
 *   node commands/migratePlanIds.js                 print the report
 *   node commands/migratePlanIds.js --report out.json   also save it as JSON
 *   node commands/migratePlanIds.js --json          print JSON only
 *
 * Run from the server folder on the target environment (staging first), so it
 * reads that environment's database through the usual DB_* env vars. Safe to run
 * repeatedly; it only runs SELECTs.
 */
require('dotenv').config();
const fs = require('fs');

// Normalise a plan name the way the migration will match on: trim, NFC,
// collapse internal whitespace, lower-case. "Pro ", "pro", "PRO" -> "pro".
const keyOf = (name) => String(name == null ? '' : name)
    .normalize('NFC')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();

// Transaction.planName prefixes that are line items, not plan purchases.
const LINE_ITEM_PREFIX = /^(Store|Addon):/i;

const main = async (args = process.argv.slice(2)) => {
    const flag = (name) => args.includes(name);
    const value = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
    if (flag('--help')) { console.log(fs.readFileSync(__filename, 'utf8').split('*/')[0]); return 0; }
    const jsonOnly = flag('--json');
    const reportPath = value('--report');
    const log = (...a) => { if (!jsonOnly) console.log(...a); };

    const { sequelize } = require('../config/database');
    const { Op } = require('sequelize');
    const Plan = require('../models/Plan');
    const User = require('../models/User');
    const Transaction = require('../models/Transaction');
    const Coupon = require('../models/Coupon');
    const SystemNotification = require('../models/SystemNotification');
    let INTERNAL = [];
    try { INTERNAL = require('../utils/planRules').INTERNAL_PLAN_NAMES || []; } catch { /* ignore */ }

    await sequelize.authenticate();

    // --- Plans table ---
    const plans = await Plan.findAll({ order: [['price', 'ASC']], raw: true });
    const byExact = new Map();      // exact name -> plan
    const byKey = new Map();        // normalised key -> [plans]
    for (const p of plans) {
        byExact.set(p.name, p);
        const k = keyOf(p.name);
        if (!byKey.has(k)) byKey.set(k, []);
        byKey.get(k).push(p);
    }

    // Resolve a referenced name against the plans table.
    // Returns { match: 'exact'|'normalised'|'none', plan, ambiguous }
    const resolve = (name) => {
        if (byExact.has(name)) return { match: 'exact', plan: byExact.get(name) };
        const k = keyOf(name);
        const hits = byKey.get(k) || [];
        if (hits.length === 1) return { match: 'normalised', plan: hits[0] };
        if (hits.length > 1) return { match: 'normalised', plan: hits[0], ambiguous: hits.map((p) => p.name) };
        return { match: 'none', plan: null };
    };

    // Group a model's values with counts: [{ value, count }]
    const groupCounts = async (model, column, where) => {
        const rows = await model.findAll({
            attributes: [column, [sequelize.fn('COUNT', sequelize.col(column)), 'count']],
            where,
            group: [column],
            raw: true,
        });
        return rows
            .map((r) => ({ value: r[column], count: Number(r.count) }))
            .sort((a, b) => b.count - a.count);
    };

    const report = { generatedAt: new Date().toISOString(), database: sequelize.getDatabaseName?.() || process.env.DB_NAME, plans: [], sections: {} };

    log('='.repeat(70));
    log('PLAN-IDS DRY RUN  (read only, nothing was changed)');
    log('='.repeat(70));
    log(`Database: ${report.database}`);
    log(`\nPlans in the Plans table: ${plans.length}`);
    for (const p of plans) {
        const tags = [p.isDefault && 'default', p.isPublic ? 'public' : 'hidden', p.isActive === false && 'inactive', INTERNAL.includes(p.name) && 'internal'].filter(Boolean).join(', ');
        log(`  • ${p.name}  (id ${p.id}${tags ? `, ${tags}` : ''})`);
        report.plans.push({ id: p.id, name: p.name, isDefault: !!p.isDefault, isPublic: !!p.isPublic, isActive: p.isActive !== false });
    }

    // --- Section builder for simple name references ---
    const buildSection = (label, items) => {
        const matched = [];
        const orphans = [];
        for (const it of items) {
            const r = resolve(it.value);
            const row = { value: it.value, count: it.count, match: r.match, resolvedTo: r.plan ? r.plan.name : null, ambiguous: r.ambiguous || null };
            (r.match === 'none' ? orphans : matched).push(row);
        }
        report.sections[label] = { matched, orphans };
        log(`\n${'-'.repeat(70)}\n${label}`);
        log(`${'-'.repeat(70)}`);
        if (!items.length) { log('  (none)'); return; }
        for (const m of matched) {
            if (m.match === 'exact') log(`  ✓ "${m.value}"  × ${m.count}  (exact)`);
            else log(`  ~ "${m.value}"  × ${m.count}  → "${m.resolvedTo}" (normalised${m.ambiguous ? `, AMBIGUOUS: ${m.ambiguous.join(' / ')}` : ''})`);
        }
        if (orphans.length) {
            log(`\n  ⚠ ORPHANS (no plan matches — decide per name):`);
            for (const o of orphans) log(`    ✗ "${o.value}"  × ${o.count}`);
        } else {
            log('  No orphans.');
        }
    };

    // --- User.plan ---
    buildSection('User.plan (accounts)', await groupCounts(User, 'plan'));

    // --- Transaction.planName (plan purchases only; Store:/Addon: are line items) ---
    const txnAll = await groupCounts(Transaction, 'planName');
    const txnPlan = txnAll.filter((t) => t.value && !LINE_ITEM_PREFIX.test(t.value));
    const txnLineItems = txnAll.filter((t) => t.value && LINE_ITEM_PREFIX.test(t.value));
    buildSection('Transaction.planName (plan purchases)', txnPlan);
    log(`\n  (${txnLineItems.reduce((n, t) => n + t.count, 0)} Store:/Addon: line-item transactions skipped — not plan purchases)`);

    // --- Coupon.applicablePlans (JSON array of plan names) ---
    const coupons = await Coupon.findAll({ attributes: ['id', 'code', 'applicablePlans'], raw: true });
    const couponRefs = [];
    for (const c of coupons) {
        const list = Array.isArray(c.applicablePlans) ? c.applicablePlans : [];
        for (const name of list) {
            const r = resolve(name);
            couponRefs.push({ coupon: c.code, value: name, match: r.match, resolvedTo: r.plan ? r.plan.name : null });
        }
    }
    report.sections['Coupon.applicablePlans'] = couponRefs;
    log(`\n${'-'.repeat(70)}\nCoupon.applicablePlans\n${'-'.repeat(70)}`);
    const couponOrphans = couponRefs.filter((r) => r.match === 'none');
    if (!couponRefs.length) log('  (no coupons restrict by plan)');
    else {
        for (const r of couponRefs) log(`  ${r.match === 'none' ? '✗' : r.match === 'exact' ? '✓' : '~'} coupon "${r.coupon}" → "${r.value}"${r.resolvedTo && r.resolvedTo !== r.value ? ` → "${r.resolvedTo}"` : ''}`);
        if (couponOrphans.length) log(`\n  ⚠ ${couponOrphans.length} coupon plan reference(s) match no plan.`);
    }

    // --- SystemNotification.target "Plan: <name>" ---
    const notifs = await SystemNotification.findAll({ attributes: ['target'], where: { target: { [Op.like]: 'Plan: %' } }, raw: true });
    const notifCounts = new Map();
    for (const n of notifs) {
        const name = n.target.replace(/^Plan:\s*/, '');
        notifCounts.set(name, (notifCounts.get(name) || 0) + 1);
    }
    buildSection('SystemNotification plan targets ("Plan: X")', [...notifCounts.entries()].map(([value, count]) => ({ value, count })).sort((a, b) => b.count - a.count));

    // --- Totals ---
    const orphanTotal = Object.entries(report.sections)
        .filter(([, v]) => v && Array.isArray(v.orphans))
        .reduce((n, [, v]) => n + v.orphans.length, 0) + couponOrphans.length;
    log(`\n${'='.repeat(70)}`);
    log(orphanTotal === 0
        ? 'RESULT: no orphans — every plan reference matches a plan (exactly or after normalising).'
        : `RESULT: ${orphanTotal} distinct orphan reference(s) need a decision (map to a plan, or leave on the fallback).`);
    log('='.repeat(70));
    report.orphanTotal = orphanTotal;

    if (reportPath) {
        fs.writeFileSync(reportPath, JSON.stringify(report, null, 2));
        log(`\nFull report written to ${reportPath}`);
    }
    if (jsonOnly) process.stdout.write(JSON.stringify(report, null, 2) + '\n');

    await sequelize.close();
    return 0;
};

if (require.main === module) {
    main()
        .then((code) => process.exit(code || 0))
        .catch((err) => { console.error('Dry run failed:', err); process.exit(1); });
}

module.exports = { keyOf, main };
