#!/usr/bin/env node
/**
 * Give every store's categories and subcategories fixed ids (WaCategory rows) and link
 * products to them (WaProduct.categoryId / subCategoryIds).
 *
 * Dry run by default: reads only and prints what would happen. Review it, then run --apply.
 *
 *   node commands/migrateCategoryIds.js                      dry run, all stores
 *   node commands/migrateCategoryIds.js --store bee-honey    dry run, one store (id or slug)
 *   node commands/migrateCategoryIds.js --report out.json    also save the full report
 *   node commands/migrateCategoryIds.js --apply              write (one transaction per store)
 *
 * Run from the server folder after deploying, once the server has started so the new table
 * and columns exist. The old name fields (WaStore.categories, WaProduct.category, ...) are
 * never changed here.
 *
 * Since the database plan's step 3, a store that is already converted is only edited by id
 * from then on (the owner's category screen, a product save) -- nothing keeps its name fields
 * in step with those edits any more. --apply on an already-converted store is a no-op (it would
 * otherwise read those now-possibly-stale names and could undo a rename or bring back a deleted
 * category); a dry run still shows what they say, for a look at the store's history.
 */
require('dotenv').config();
const fs = require('fs');
const { syncStore } = require('../services/storeCategories');

const main = async (args = process.argv.slice(2)) => {
    const flag = (name) => args.includes(name);
    const value = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
    const apply = flag('--apply');
    const only = value('--store');
    const reportPath = value('--report');
    if (flag('--help')) { console.log(fs.readFileSync(__filename, 'utf8').split('*/')[0]); return 0; }

    const { sequelize } = require('../config/database');
    const WaStore = require('../models/WaStore');
    require('../models/WaProduct');
    require('../models/WaCategory');
    await sequelize.authenticate();

    // The table and columns come from the server's startup schema sync
    const qi = sequelize.getQueryInterface();
    const tables = (await qi.showAllTables()).map((t) => (typeof t === 'string' ? t : t.tableName));
    const productCols = await qi.describeTable('WaProducts');
    const storeCols = await qi.describeTable('WaStores');
    const categoryCols = tables.includes('WaCategories') ? await qi.describeTable('WaCategories') : {};
    if (!categoryCols.aliases || !productCols.categoryId || !productCols.subCategoryIds || !storeCols.categoryIdsSyncedAt) {
        console.error('The WaCategories table or the new columns are missing. Deploy this version and start the server once, then run this again.');
        return 1;
    }

    const { Op } = require('sequelize');
    const where = only ? { [Op.or]: [{ slug: only }, ...(/^[0-9a-f-]{36}$/i.test(only) ? [{ id: only }] : [])] } : {};
    const stores = await WaStore.findAll({ where, attributes: ['id', 'categoryIdsSyncedAt'], order: [['createdAt', 'ASC']], raw: true });
    if (!stores.length) { console.error(only ? `No store matches "${only}".` : 'No stores.'); return 1; }

    console.log(`${apply ? 'APPLYING' : 'DRY RUN (nothing is written)'}: ${stores.length} store(s)\n`);
    const results = [];
    const totals = { stores: 0, failed: 0, create: 0, update: 0, delete: 0, relinkProducts: 0, merged: 0, fromProducts: 0, subsFromProducts: 0 };
    for (const { id, categoryIdsSyncedAt } of stores) {
        if (apply && categoryIdsSyncedAt) {
            console.log(`${id} (already converted): skipped -- --apply no longer re-syncs a converted store from its name fields (database plan, step 3)`);
            totals.stores += 1;
            continue;
        }
        try {
            const r = await syncStore(id, { apply, force: true });
            results.push(r);
            totals.stores += 1;
            ['create', 'update', 'delete', 'relinkProducts'].forEach((k) => { totals[k] += r[k] || 0; });
            totals.merged += r.report.merged.length;
            totals.fromProducts += r.report.fromProducts.length;
            totals.subsFromProducts += r.report.subsFromProducts.length;
            const notes = [];
            if (r.report.merged.length) notes.push(`merged: ${r.report.merged.map((m) => `${m.variants.map((v) => JSON.stringify(v)).join(' + ')} -> "${m.name}"`).join('; ')}`);
            if (r.report.fromProducts.length) notes.push(`only on products: ${r.report.fromProducts.join(', ')}`);
            if (r.report.subsFromProducts.length) notes.push(`subcategories only on products: ${r.report.subsFromProducts.map((s) => `${s.category} › ${s.name}`).join(', ')}`);
            if (r.report.staleSubcategoryParents.length) notes.push(`subcategory lists for missing categories (skipped): ${r.report.staleSubcategoryParents.join(', ')}`);
            if (r.report.productsWithSubsButNoCategory) notes.push(`${r.report.productsWithSubsButNoCategory} product(s) have subcategories but no category (left unlinked)`);
            console.log(`${r.storeSlug || r.storeId}${r.alreadyConverted ? ' (already converted)' : ''}: ${r.categories} categories, ${r.subcategories} subcategories, ${r.products} products | create ${r.create}, update ${r.update}, delete ${r.delete}, relink ${r.relinkProducts} products`);
            notes.forEach((n) => console.log(`    - ${n}`));
        } catch (err) {
            totals.failed += 1;
            results.push({ storeId: id, error: err.message });
            console.error(`${id}: FAILED - ${err.message}${apply ? ' (this store was rolled back)' : ''}`);
        }
    }

    console.log(`\nTotal: ${totals.stores} store(s) ok, ${totals.failed} failed | create ${totals.create}, update ${totals.update}, delete ${totals.delete}, relink ${totals.relinkProducts} products | ${totals.merged} merges, ${totals.fromProducts} categories only on products, ${totals.subsFromProducts} subcategories only on products`);
    if (!apply) console.log('Nothing was written. When this looks right, run again with --apply.');
    if (reportPath) {
        fs.writeFileSync(reportPath, JSON.stringify({ apply, at: new Date().toISOString(), totals, stores: results }, null, 2));
        console.log(`Full report: ${reportPath}`);
    }
    await sequelize.close();
    return totals.failed ? 1 : 0;
};

if (require.main === module) {
    main().then((code) => process.exit(code)).catch((err) => { console.error(err); process.exit(1); });
}

module.exports = { main };
