// Database plan, category-ids retirement, step 3 part 2: drop the old category name columns.
//
// Since the step 3 part 1 release every write path resolves a category name straight to a
// WaCategory row's id instead of writing the name and syncing afterward, and nothing reads
// these columns any more: a reply recomputes the same names fresh from the rows
// (services/storeCategories.js projectStoreCategories / projectProductCategories). The models
// no longer list them.
//
// Kept on purpose: WaStores.featuredCategories, homepageCollections, collectionProducts,
// megaMenu -- these are owner-picked lists with no WaCategory row of its own to read them back
// from, so they stay name-keyed and are still kept in sync by services/storeCategoryEdits.js.
//
// Take a Coolify backup first: the values in these columns are not copied anywhere else.
// Undo: `down` adds the columns back (empty) with their old defaults; the values come back only
// from a backup.
const STORE_COLUMNS = [
    ['categories', "json DEFAULT '[]'::json"],
    ['categoryImages', "json DEFAULT '{}'::json"],
    ['hiddenCategories', "json DEFAULT '[]'::json"],
    ['categoryDetails', "json DEFAULT '{}'::json"],
    ['subcategories', "json DEFAULT '{}'::json"],
];
const PRODUCT_COLUMNS = [
    ['category', 'character varying(255)'],
    ['subCategories', "json DEFAULT '[]'::json"],
];

module.exports = {
    STORE_COLUMNS, PRODUCT_COLUMNS,
    async up({ context: { sequelize } }, log = console) {
        await sequelize.transaction(async (t) => {
            const q = (sql) => sequelize.query(sql, { transaction: t });
            await q(`ALTER TABLE "WaStores" ${STORE_COLUMNS.map(([c]) => `DROP COLUMN IF EXISTS "${c}"`).join(', ')}`);
            await q(`ALTER TABLE "WaProducts" ${PRODUCT_COLUMNS.map(([c]) => `DROP COLUMN IF EXISTS "${c}"`).join(', ')}`);
        });
        log.log?.('[MIGRATIONS] Old category name columns dropped from WaStores and WaProducts.');
    },
    async down({ context: { sequelize } }) {
        await sequelize.transaction(async (t) => {
            const q = (sql) => sequelize.query(sql, { transaction: t });
            await q(`ALTER TABLE "WaStores" ${STORE_COLUMNS.map(([c, type]) => `ADD COLUMN IF NOT EXISTS "${c}" ${type}`).join(', ')}`);
            await q(`ALTER TABLE "WaProducts" ${PRODUCT_COLUMNS.map(([c, type]) => `ADD COLUMN IF NOT EXISTS "${c}" ${type}`).join(', ')}`);
        });
    },
};
