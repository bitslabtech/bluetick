// Check of the store category move to ids (database plan, "retire the old category name fields").
// READ-ONLY: it only runs SELECTs. Output is counts and store ids only: no category or product names.
//
// Obsolete once the old name columns are dropped (step 3 part 2): this script exists to compare
// them against the rows, a check that made sense only before the drop. It was last run and
// confirmed clean (8/8 stores converted, 0 differences) right before step 3 part 1 began.
//
// Before the old name fields (WaStores.categories, categoryImages, hiddenCategories, categoryDetails,
// subcategories, WaProducts.category / subCategories) can be retired, every store must be converted and every
// product must point at its category by id. This shows how far that is:
//   - stores converted (categoryIdsSyncedAt set) and not converted yet
//   - products with a category name but no categoryId
//   - products whose category name differs from the name of the row their categoryId points to
//   - products whose subcategory names have no subCategoryIds
//   - converted stores whose name fields differ from their WaCategory rows
//
// How to run: Coolify -> the app (server) -> Terminal:
//   node scripts/db-reports/check-category-ids.js
// All zeros (and "not converted: 0") means the name fields only repeat what the rows say.
require('dotenv').config();

(async () => {
    const { sequelize } = require('../../config/database');
    const q = (sql) => sequelize.query(sql, { type: sequelize.QueryTypes.SELECT });
    const key = (s) => String(s || '').trim().normalize('NFC').replace(/\s+/g, ' ').toLowerCase();
    const list = (v) => { try { const a = typeof v === 'string' ? JSON.parse(v) : v; return Array.isArray(a) ? a : []; } catch { return []; } };

    const [{ total, converted }] = await q(`SELECT COUNT(*)::int AS total, COUNT("categoryIdsSyncedAt")::int AS converted FROM "WaStores"`);
    console.log(`Stores: ${total}   converted: ${converted}   not converted: ${total - converted}`);
    const open = await q(`SELECT s.id, COUNT(p.id)::int AS products,
                                 COUNT(p.id) FILTER (WHERE COALESCE(p."category",'') <> '')::int AS "withCategory"
                            FROM "WaStores" s LEFT JOIN "WaProducts" p ON p."storeId" = s.id
                           WHERE s."categoryIdsSyncedAt" IS NULL GROUP BY s.id ORDER BY s.id`);
    for (const r of open) console.log(`  not converted: store ${r.id}  ${r.products} products, ${r.withCategory} with a category name`);

    const [a] = await q(`SELECT COUNT(*)::int AS n FROM "WaProducts" p JOIN "WaStores" s ON s.id = p."storeId"
                          WHERE s."categoryIdsSyncedAt" IS NOT NULL AND COALESCE(p."category",'') <> '' AND p."categoryId" IS NULL`);
    console.log(`Products in converted stores with a category name but no categoryId: ${a.n}`);
    const rows = await q(`SELECT p."category" AS name, c."name" AS "rowName" FROM "WaProducts" p JOIN "WaCategories" c ON c.id = p."categoryId"`);
    console.log(`Products whose name differs from their category row (ignoring case and spaces): ${rows.filter((r) => key(r.name) !== key(r.rowName)).length} of ${rows.length}`);
    const subs = await q(`SELECT p."subCategories" AS names, p."subCategoryIds" AS ids FROM "WaProducts" p JOIN "WaStores" s ON s.id = p."storeId"
                           WHERE s."categoryIdsSyncedAt" IS NOT NULL`);
    console.log(`Products in converted stores with subcategory names but no ids: ${subs.filter((r) => list(r.names).length && !list(r.ids).length).length}`);

    let differ = 0;
    const stores = await q(`SELECT id, "categories" FROM "WaStores" WHERE "categoryIdsSyncedAt" IS NOT NULL`);
    for (const s of stores) {
        const top = await q(`SELECT "name" FROM "WaCategories" WHERE "storeId" = '${s.id}' AND "parentId" IS NULL`);
        const have = new Set(list(s.categories).map(key)), want = new Set(top.map((r) => key(r.name)));
        if (have.size !== want.size || [...want].some((k) => !have.has(k))) { differ += 1; console.log(`  name list differs from rows: store ${s.id}`); }
    }
    console.log(`Converted stores whose category name list differs from their rows: ${differ}`);
    await sequelize.close();
})().catch((e) => { console.error('Check failed:', e.message); process.exit(1); });
