#!/usr/bin/env node
/**
 * Plan-ids migration command (stage 1).
 *
 * DRY RUN by default: reports how accounts (User.plan), orders
 * (Transaction.planName), coupons (applicablePlans) and notifications
 * (SystemNotification "Plan: X") reference plans by name, which match a plan
 * (exactly, after normalising, or via an alias) and which do not ("orphans").
 *
 * With --apply it BACKFILLS the new id columns (User.planId, Transaction.planId
 * + kind, Coupon.applicablePlanIds, SystemNotification.targetPlanId, and
 * Plan.isInternal). It NEVER changes the name fields — history stays as recorded
 * (user decision #3) — and leaves planId null for orphans like the "Free"
 * sentinel (there is no Free plan; those accounts are unpaid — user decision #1).
 *
 *   node commands/migratePlanIds.js                 dry run, print the report
 *   node commands/migratePlanIds.js --report out.json   dry run + save JSON
 *   node commands/migratePlanIds.js --json          dry run, JSON only
 *   node commands/migratePlanIds.js --apply         backfill the id columns
 *
 * Run from the server folder on the target environment after deploying this
 * version and starting the server once (so the new columns exist). Safe to run
 * again: --apply recomputes the ids idempotently.
 */
require('dotenv').config();
const fs = require('fs');
const { keyOf, buildIndex, resolvePlan, kindOfPlanName } = require('../services/planIds');

const LINE_ITEM_PREFIX = /^(Store|Addon):/i;

const main = async (args = process.argv.slice(2)) => {
    const flag = (name) => args.includes(name);
    const value = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
    if (flag('--help')) { console.log(fs.readFileSync(__filename, 'utf8').split('*/')[0]); return 0; }
    const apply = flag('--apply');
    const jsonOnly = flag('--json');
    const reportPath = value('--report');
    const batchSize = Number(value('--batch')) || 500;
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

    const plans = await Plan.findAll({ order: [['price', 'ASC']], raw: true });
    const index = buildIndex(plans);
    const resolve = (ref) => resolvePlan(ref, index);

    const report = { generatedAt: new Date().toISOString(), mode: apply ? 'apply' : 'dry-run', database: process.env.DB_NAME, plans: [], sections: {} };

    log('='.repeat(70));
    log(apply ? 'PLAN-IDS BACKFILL  (--apply: writing id columns)' : 'PLAN-IDS DRY RUN  (read only, nothing was changed)');
    log('='.repeat(70));
    log(`Database: ${report.database}`);
    log(`\nPlans in the Plans table: ${plans.length}`);
    for (const p of plans) {
        const tags = [p.isDefault && 'default', p.isPublic ? 'public' : 'hidden', p.isActive === false && 'inactive', INTERNAL.includes(p.name) && 'internal'].filter(Boolean).join(', ');
        log(`  • ${p.name}  (id ${p.id}${tags ? `, ${tags}` : ''})`);
        report.plans.push({ id: p.id, name: p.name, isPublic: !!p.isPublic, isInternal: INTERNAL.includes(p.name) });
    }

    const buildSection = (label, items) => {
        const matched = [];
        const orphans = [];
        for (const it of items) {
            const r = resolve(it.value);
            const row = { value: it.value, count: it.count, match: r.match, resolvedTo: r.plan ? r.plan.name : null, planId: r.plan ? r.plan.id : null, ambiguous: r.ambiguous || null };
            (r.match === 'none' ? orphans : matched).push(row);
        }
        report.sections[label] = { matched, orphans };
        log(`\n${'-'.repeat(70)}\n${label}\n${'-'.repeat(70)}`);
        if (!items.length) { log('  (none)'); return; }
        for (const m of matched) {
            if (m.match === 'exact') log(`  ✓ "${m.value}"  × ${m.count}  (exact)`);
            else log(`  ~ "${m.value}"  × ${m.count}  → "${m.resolvedTo}" (${m.match}${m.ambiguous ? `, AMBIGUOUS: ${m.ambiguous.join(' / ')}` : ''})`);
        }
        if (orphans.length) {
            log(`\n  ⚠ ORPHANS (no plan matches → planId stays null):`);
            for (const o of orphans) log(`    ✗ "${o.value}"  × ${o.count}`);
        } else log('  No orphans.');
    };

    const groupCounts = async (model, column, where) => {
        const rows = await model.findAll({
            attributes: [column, [sequelize.fn('COUNT', sequelize.col(column)), 'count']],
            where, group: [column], raw: true,
        });
        return rows.map((r) => ({ value: r[column], count: Number(r.count) })).sort((a, b) => b.count - a.count);
    };

    buildSection('User.plan (accounts)', await groupCounts(User, 'plan'));

    const txnAll = await groupCounts(Transaction, 'planName');
    const txnPlan = txnAll.filter((t) => t.value && !LINE_ITEM_PREFIX.test(t.value));
    const txnLineItems = txnAll.filter((t) => t.value && LINE_ITEM_PREFIX.test(t.value));
    buildSection('Transaction.planName (plan purchases)', txnPlan);
    log(`\n  (${txnLineItems.reduce((n, t) => n + t.count, 0)} Store:/Addon: line-item transactions → kind store/addon, planId null)`);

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
        if (couponOrphans.length) log(`\n  ⚠ ${couponOrphans.length} coupon plan reference(s) match no plan (dropped from applicablePlanIds).`);
    }

    const notifs = await SystemNotification.findAll({ attributes: ['target'], where: { target: { [Op.like]: 'Plan: %' } }, raw: true });
    const notifCounts = new Map();
    for (const n of notifs) {
        const name = n.target.replace(/^Plan:\s*/, '');
        notifCounts.set(name, (notifCounts.get(name) || 0) + 1);
    }
    buildSection('SystemNotification plan targets ("Plan: X")', [...notifCounts.entries()].map(([value, count]) => ({ value, count })).sort((a, b) => b.count - a.count));

    const orphanTotal = Object.entries(report.sections)
        .filter(([, v]) => v && Array.isArray(v.orphans))
        .reduce((n, [, v]) => n + v.orphans.length, 0) + couponOrphans.length;
    report.orphanTotal = orphanTotal;

    // ── Backfill ────────────────────────────────────────────────────────────
    if (apply) {
        log(`\n${'='.repeat(70)}\nBACKFILL\n${'='.repeat(70)}`);

        // Plan.isInternal (and keep existing aliases)
        let internalSet = 0;
        for (const p of plans) {
            const shouldBe = INTERNAL.includes(p.name);
            if (!!p.isInternal !== shouldBe) { await Plan.update({ isInternal: shouldBe }, { where: { id: p.id } }); internalSet++; }
        }
        log(`Plan.isInternal: set on ${internalSet} plan(s).`);

        // Users
        const counts = { user: 0, userNull: 0, txn: 0, coupon: 0, notif: 0 };
        await (async () => {
            let offset = 0;
            for (;;) {
                const batch = await User.findAll({ attributes: ['id', 'plan'], order: [['createdAt', 'ASC']], limit: batchSize, offset, raw: true });
                if (!batch.length) break;
                await sequelize.transaction(async (t) => {
                    for (const u of batch) {
                        const id = resolve(u.plan).plan?.id || null;
                        if (id === null) counts.userNull++;
                        await User.update({ planId: id }, { where: { id: u.id }, transaction: t });
                        counts.user++;
                    }
                });
                offset += batch.length;
            }
        })();
        log(`User.planId: set on ${counts.user} account(s) (${counts.userNull} left null = unpaid/orphan).`);

        // Transactions
        await (async () => {
            let offset = 0;
            for (;;) {
                const batch = await Transaction.findAll({ attributes: ['id', 'planName'], order: [['createdAt', 'ASC']], limit: batchSize, offset, raw: true });
                if (!batch.length) break;
                await sequelize.transaction(async (t) => {
                    for (const tx of batch) {
                        const kind = kindOfPlanName(tx.planName || '');
                        const planId = kind === 'plan' ? (resolve(tx.planName).plan?.id || null) : null;
                        await Transaction.update({ kind, planId }, { where: { id: tx.id }, transaction: t });
                        counts.txn++;
                    }
                });
                offset += batch.length;
            }
        })();
        log(`Transaction: kind + planId set on ${counts.txn} row(s).`);

        // Coupons
        for (const c of coupons) {
            const names = Array.isArray(c.applicablePlans) ? c.applicablePlans : [];
            const ids = [...new Set(names.map((n) => resolve(n).plan?.id).filter(Boolean))];
            await Coupon.update({ applicablePlanIds: ids }, { where: { id: c.id } });
            counts.coupon++;
        }
        log(`Coupon.applicablePlanIds: set on ${counts.coupon} coupon(s).`);

        // Notifications ("Plan: X")
        const planNotifs = await SystemNotification.findAll({ attributes: ['id', 'target'], where: { target: { [Op.like]: 'Plan: %' } }, raw: true });
        for (const n of planNotifs) {
            const name = n.target.replace(/^Plan:\s*/, '');
            const id = resolve(name).plan?.id || null;
            await SystemNotification.update({ targetPlanId: id }, { where: { id: n.id } });
            counts.notif++;
        }
        log(`SystemNotification.targetPlanId: set on ${counts.notif} plan-targeted notification(s).`);

        report.applied = counts;
        log(`\n${'='.repeat(70)}\nBackfill complete. Name fields were NOT changed.`);
        log('='.repeat(70));
    } else {
        log(`\n${'='.repeat(70)}`);
        log(orphanTotal === 0
            ? 'RESULT: no orphans — every plan reference matches a plan. Re-run with --apply to backfill the id columns.'
            : `RESULT: ${orphanTotal} distinct orphan reference(s) will get a null id (left unpaid/unmatched). Re-run with --apply to backfill.`);
        log('='.repeat(70));
    }

    if (reportPath) { fs.writeFileSync(reportPath, JSON.stringify(report, null, 2)); log(`\nFull report written to ${reportPath}`); }
    if (jsonOnly) process.stdout.write(JSON.stringify(report, null, 2) + '\n');

    await sequelize.close();
    return 0;
};

if (require.main === module) {
    main().then((code) => process.exit(code || 0)).catch((err) => { console.error('Plan-ids command failed:', err); process.exit(1); });
}

module.exports = { keyOf, kindOfPlanName, main };
