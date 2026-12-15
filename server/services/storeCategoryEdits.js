/**
 * Owner edits to a converted store's categories, by id (stage 3 of moving categories to ids).
 *
 * Each edit changes WaCategory rows and then, in the same transaction, rewrites everything that
 * saves a category by name rather than by id, so nothing is left pointing at an old name:
 *   - featured categories, homepage collections, collection product order and menu links
 *     (/?cat=Name&sub=Sub, and a menu label that was the old name) -- these have no row of their
 *     own to be read back from, so they still need this;
 *   - the products' categoryId / subCategoryIds, when a category is dropped or merged.
 * The store's own name fields (categories, categoryImages, hiddenCategories, categoryDetails,
 * subcategories) and the products' category / subCategories text are retired (database plan,
 * step 3): a GET already re-derives them from the rows, so they are never written here, and the
 * old name-based sync (storeCategories.syncStore) is never run on a converted store any more.
 *
 * A renamed category keeps its id and slug (the page stays at /category/<slug>), and its old
 * name is kept in `aliases` so old links and saved names still find it.
 *
 *   createCategory(storeId, userId, { parentId?, name, image?, description?, metaTitle?, metaDesc?, hidden? })
 *   updateCategory(storeId, userId, id, { name?, image?, description?, metaTitle?, metaDesc?, hidden? })
 *   deleteCategory(storeId, userId, id)       also its subcategories; its products become Uncategorized
 *   reorderCategories(storeId, userId, { parentId?, ids })
 *   readCategories(storeId, userId)           { converted, tree, counts }
 */
const { keyOf, slugify, uniqueSlug, parseJson, aliasesOf, buildCategoryIndex, projectStoreCategories } = require('./storeCategories');

const MAX_NAME = 100;
const MAX_ALIASES = 20;
const TEXT_LIMITS = { image: 2000, description: 5000, metaTitle: 255, metaDesc: 1000 };

class CategoryEditError extends Error {
    constructor(status, message, code) {
        super(message);
        this.status = status;
        this.code = code;
    }
}

// ── Pure helpers ────────────────────────────────────────────────────────────

// Same format as client/src/utils/storeMenuLinks.js: names as typed, split on the last "&sub="
const LINK_PREFIX = '/?cat=';
const LINK_SUB = '&sub=';
const parseCategoryLink = (link) => {
    if (typeof link !== 'string' || !link.startsWith(LINK_PREFIX)) return null;
    const rest = link.slice(LINK_PREFIX.length);
    const i = rest.lastIndexOf(LINK_SUB);
    return i === -1 ? { category: rest, sub: '' } : { category: rest.slice(0, i), sub: rest.slice(i + LINK_SUB.length) };
};
const buildCategoryLink = (category, sub = '') => `${LINK_PREFIX}${category}${sub ? `${LINK_SUB}${sub}` : ''}`;

const cleanName = (v) => (typeof v === 'string' ? v.trim().replace(/\s+/g, ' ') : '');

/** Validated row fields from a request body; only the fields present. Throws CategoryEditError. */
const readFields = (body, { requireName = false } = {}) => {
    const out = {};
    if (body.name !== undefined || requireName) {
        const name = cleanName(body.name);
        if (!name) throw new CategoryEditError(400, 'Name is required');
        if (name.length > MAX_NAME) throw new CategoryEditError(400, `Name is too long (at most ${MAX_NAME} characters)`);
        out.name = name;
    }
    for (const [f, max] of Object.entries(TEXT_LIMITS)) {
        if (body[f] === undefined) continue;
        if (body[f] !== null && typeof body[f] !== 'string') throw new CategoryEditError(400, `${f} must be text`);
        const v = (body[f] || '').trim();
        if (v.length > max) throw new CategoryEditError(400, `${f} is too long (at most ${max} characters)`);
        out[f] = v || null;
    }
    if (body.hidden !== undefined) out.hidden = body.hidden === true;
    return out;
};

/**
 * Point saved names at the categories' current names.
 * `before` and `after` are category indexes from before and after the edit: a saved name is
 * looked up in `before` (or, failing that, `after`), and replaced with the current name of that id.
 * Names of deleted categories (dropIds) are removed from featured categories and collections.
 * @returns {object} only the store fields that changed
 */
const rewriteSavedNames = (store, before, after, dropIds = new Set()) => {
    const changes = {};
    const idOf = (name, parentId = null) => {
        if (typeof name !== 'string') return null;
        const r = before.find(name, parentId) || after.find(name, parentId);
        return r ? r.id : null;
    };
    const currentName = (id) => after.byId.get(id)?.name;

    const renameList = (field) => {
        const list = parseJson(store[field], []);
        if (!Array.isArray(list)) return;
        const seen = new Set();
        const next = [];
        for (const n of list) {
            const id = typeof n === 'string' ? idOf(n) : null;
            if (id && dropIds.has(id)) continue;
            const name = (id && currentName(id)) || n;
            const k = typeof name === 'string' ? keyOf(name) : JSON.stringify(name);
            if (seen.has(k)) continue;
            seen.add(k);
            next.push(name);
        }
        if (JSON.stringify(next) !== JSON.stringify(list)) changes[field] = next;
    };
    // featuredCategories is a list the owner picks (Visual Editor), not read back from the rows
    // the way categories/categoryImages/etc. are, so it still needs renaming and drop-cleanup
    // here, the same as homepageCollections
    renameList('featuredCategories');
    renameList('homepageCollections');

    const order = parseJson(store.collectionProducts, null);
    if (order && typeof order === 'object' && !Array.isArray(order)) {
        const next = {};
        for (const [name, ids] of Object.entries(order)) {
            const id = idOf(name);
            if (id && dropIds.has(id)) continue;
            const current = (id && currentName(id)) || name;
            if (!(current in next)) next[current] = ids;
        }
        if (JSON.stringify(next) !== JSON.stringify(order)) changes.collectionProducts = next;
    }

    const menu = parseJson(store.megaMenu, null);
    if (Array.isArray(menu)) {
        const fixItem = (item) => {
            if (!item || typeof item !== 'object') return item;
            let out = item;
            const link = parseCategoryLink(item.link);
            if (link) {
                const catId = idOf(link.category);
                const cat = catId && after.byId.get(catId);
                if (cat) {
                    let sub = link.sub;
                    if (sub) {
                        const subId = idOf(sub, catId);
                        const row = subId && after.byId.get(subId);
                        if (row) sub = row.name;
                    }
                    const newLink = buildCategoryLink(cat.name, sub);
                    // A label the owner left as the category's (or subcategory's) name follows the rename
                    const oldLabelName = link.sub || link.category;
                    const newLabelName = link.sub ? sub : cat.name;
                    const label = item.label === oldLabelName ? newLabelName : item.label;
                    if (newLink !== item.link || label !== item.label) out = { ...item, link: newLink, label };
                }
            }
            if (Array.isArray(item.children)) {
                const children = item.children.map(fixItem);
                if (children.some((c, i) => c !== item.children[i])) out = { ...out, children };
            }
            return out;
        };
        const next = menu.map(fixItem);
        if (next.some((m, i) => m !== menu[i])) changes.megaMenu = next;
    }
    return changes;
};

/** The store's name fields as the rows say (same shapes as before), only those that changed. */
const nameFieldsFromRows = (store, after) => {
    const proj = projectStoreCategories({}, after);
    const changes = {};
    for (const f of ['categories', 'categoryImages', 'hiddenCategories', 'categoryDetails', 'subcategories']) {
        if (JSON.stringify(parseJson(store[f], null)) !== JSON.stringify(proj[f])) changes[f] = proj[f];
    }
    return changes;
};

/**
 * Product names from their ids, after an edit. Products whose category was deleted become
 * Uncategorized; deleted subcategories are dropped. Products without ids keep their names,
 * unless the name was a deleted category's.
 * @returns {Array<{ id, values }>} only products that change
 */
const productNameUpdates = (products, before, after, dropIds = new Set()) => {
    const updates = [];
    for (const p of products) {
        const ids = parseJson(p.subCategoryIds, []);
        const oldSubIds = Array.isArray(ids) ? ids : [];
        const oldSubs = parseJson(p.subCategories, []);
        let categoryId = p.categoryId || null;
        let subIds = oldSubIds;
        let category = p.category ?? null;
        let subs = Array.isArray(oldSubs) ? oldSubs : [];

        if (categoryId) {
            if (dropIds.has(categoryId) || !after.byId.has(categoryId)) {
                categoryId = null; category = null; subIds = []; subs = [];
            } else {
                category = after.byId.get(categoryId).name;
                subIds = oldSubIds.filter((id) => after.byId.has(id) && !dropIds.has(id));
                if (oldSubIds.length) subs = subIds.map((id) => after.byId.get(id).name);
            }
        } else if (category) {
            const r = before.find(category);
            if (r && dropIds.has(r.id)) { category = null; subs = []; subIds = []; }
        }

        // The name columns are retired (database plan, step 3) and never written here any
        // more; only the ids -- a dropped or merged category still has to clear/relink them
        const values = {};
        if ((p.categoryId || null) !== categoryId) values.categoryId = categoryId;
        if (JSON.stringify(oldSubIds) !== JSON.stringify(subIds)) values.subCategoryIds = subIds;
        if (Object.keys(values).length) updates.push({ id: p.id, values });
    }
    return updates;
};

/** Product counts per category and subcategory id. */
const countProducts = (products) => {
    const counts = {};
    for (const p of products) {
        if (p.categoryId) counts[p.categoryId] = (counts[p.categoryId] || 0) + 1;
        const subs = parseJson(p.subCategoryIds, []);
        if (Array.isArray(subs)) subs.forEach((id) => { counts[id] = (counts[id] || 0) + 1; });
    }
    return counts;
};

// ── Database ────────────────────────────────────────────────────────────────

const STORE_ATTRS = ['id', 'userId', 'categoryIdsSyncedAt', 'categories', 'categoryImages', 'hiddenCategories',
    'categoryDetails', 'subcategories', 'featuredCategories', 'homepageCollections', 'collectionProducts', 'megaMenu'];
const PRODUCT_ATTRS = ['id', 'category', 'subCategories', 'categoryId', 'subCategoryIds'];

const models = () => ({
    sequelize: require('../config/database').sequelize,
    WaStore: require('../models/WaStore'),
    WaProduct: require('../models/WaProduct'),
    WaCategory: require('../models/WaCategory'),
});

const loadRows = (WaCategory, storeId, transaction) => WaCategory.findAll({ where: { storeId }, raw: true, transaction });

const treeOf = (idx) => projectStoreCategories({}, idx).categoryTree;

/**
 * Run one edit in a transaction with the store row locked. `edit(ctx)` changes rows and returns
 * { dropIds? }; afterwards names everywhere are rewritten from the rows.
 */
const withStore = async (storeId, userId, edit) => {
    const { sequelize, WaStore, WaProduct, WaCategory } = models();
    return sequelize.transaction(async (transaction) => {
        const store = await WaStore.findOne({
            where: { id: storeId, userId }, attributes: STORE_ATTRS, transaction, lock: transaction.LOCK.UPDATE,
        });
        if (!store) throw new CategoryEditError(404, 'Store not found');
        if (!store.categoryIdsSyncedAt) throw new CategoryEditError(409, 'This store still uses category names', 'not_converted');

        const before = buildCategoryIndex(await loadRows(WaCategory, storeId, transaction));
        const result = (await edit({ before, transaction, WaCategory })) || {};
        const dropIds = result.dropIds || new Set();
        const after = buildCategoryIndex(await loadRows(WaCategory, storeId, transaction));

        // The store's own name fields (categories, categoryImages, hiddenCategories,
        // categoryDetails, subcategories) are retired (database plan, step 3): a GET already
        // re-derives them from the rows, so they are never written here any more. The saved
        // links that still use a name as their key (homepageCollections, collectionProducts,
        // megaMenu) are not retired and still need rewriting after a rename or delete.
        const storeChanges = rewriteSavedNames(store, before, after, dropIds);
        if (Object.keys(storeChanges).length) await store.update(storeChanges, { transaction });

        const products = await WaProduct.findAll({ where: { storeId }, attributes: PRODUCT_ATTRS, raw: true, transaction });
        const updates = productNameUpdates(products, before, after, dropIds);
        const groups = new Map();
        for (const u of updates) {
            const k = JSON.stringify(u.values);
            if (!groups.has(k)) groups.set(k, { values: u.values, ids: [] });
            groups.get(k).ids.push(u.id);
        }
        for (const g of groups.values()) await WaProduct.update(g.values, { where: { id: g.ids, storeId }, transaction });

        const changed = new Map(updates.map((u) => [u.id, u.values]));
        const finalProducts = products.map((p) => ({ ...p, ...(changed.get(p.id) || {}) }));
        return {
            ...result.response,
            tree: treeOf(after),
            counts: countProducts(finalProducts),
            store: { ...nameFieldsFromRows({}, after), ...storeChanges },
            productsUpdated: updates.length,
        };
    });
};

const siblingsOf = (idx, parentId) => (parentId ? idx.childrenOf(parentId) : idx.top);

/** A name taken by another sibling: 409. An old name of a sibling moves to the new owner. */
const claimName = async (idx, parentId, name, selfId, { WaCategory, transaction, storeId }) => {
    const k = keyOf(name);
    const clash = siblingsOf(idx, parentId).find((r) => r.id !== selfId && keyOf(r.name) === k);
    if (clash) throw new CategoryEditError(409, `"${clash.name}" already exists${parentId ? ' in this category' : ''}`, 'name_taken');
    for (const r of siblingsOf(idx, parentId)) {
        if (r.id === selfId) continue;
        const aliases = aliasesOf(r);
        const kept = aliases.filter((a) => keyOf(a) !== k);
        if (kept.length !== aliases.length) await WaCategory.update({ aliases: kept }, { where: { id: r.id, storeId }, transaction });
    }
};

async function createCategory(storeId, userId, body = {}) {
    const fields = readFields(body, { requireName: true });
    const parentId = body.parentId || null;
    return withStore(storeId, userId, async ({ before, transaction, WaCategory }) => {
        if (parentId) {
            const parent = before.byId.get(parentId);
            if (!parent || parent.parentId) throw new CategoryEditError(404, 'Category not found');
            delete fields.hidden; // only top-level categories can be hidden
        }
        await claimName(before, parentId, fields.name, null, { WaCategory, transaction, storeId });
        const siblings = siblingsOf(before, parentId);
        const slug = uniqueSlug(slugify(fields.name), new Set(siblings.map((r) => r.slug)));
        const position = siblings.reduce((m, r) => Math.max(m, r.position || 0), -1) + 1;
        const row = await WaCategory.create({
            storeId, parentId, slug, position, aliases: [], hidden: false,
            image: null, description: null, metaTitle: null, metaDesc: null, ...fields,
        }, { transaction });
        return { response: { id: row.id } };
    });
}

async function updateCategory(storeId, userId, id, body = {}) {
    const fields = readFields(body);
    return withStore(storeId, userId, async ({ before, transaction, WaCategory }) => {
        const row = before.byId.get(id);
        if (!row) throw new CategoryEditError(404, 'Category not found');
        if (row.parentId) delete fields.hidden;
        if (fields.name !== undefined && fields.name !== row.name) {
            await claimName(before, row.parentId, fields.name, row.id, { WaCategory, transaction, storeId });
            // Keep the old name, so old links and saved names still find this category
            const k = keyOf(fields.name);
            const aliases = [row.name, ...aliasesOf(row)].filter((a) => keyOf(a) !== k);
            fields.aliases = [...new Map(aliases.map((a) => [keyOf(a), a])).values()].slice(0, MAX_ALIASES);
        }
        if (Object.keys(fields).length) await WaCategory.update(fields, { where: { id, storeId }, transaction });
        return { response: { id } };
    });
}

// Give categories new positions in one UPDATE, only those whose position changes (plan 7.1,
// Phase 3 batch 5; before 13 Dec 2026 each category was saved separately).
//   moves: [{ id, position, was }]
async function setPositions(storeId, moves, transaction) {
    const changed = moves.filter((m) => (m.was || 0) !== m.position);
    if (!changed.length) return;
    const replacements = { storeId };
    changed.forEach((m, k) => { replacements[`id${k}`] = m.id; });
    await models().sequelize.query(`
        UPDATE "WaCategories" SET "position" = CASE "id"::text ${changed.map((m, k) => `WHEN :id${k} THEN ${Number(m.position)}`).join(' ')} END,
               "updatedAt" = NOW()
         WHERE "storeId" = :storeId AND "id"::text IN (${changed.map((_, k) => `:id${k}`).join(', ')})`,
        { replacements, transaction });
    // Raw SQL skips model hooks: clear the cached storefront (now and after commit). Phase 4.4a
    const clear = () => require('./storefrontCache').clearStore(storeId);
    clear();
    if (transaction && typeof transaction.afterCommit === 'function') transaction.afterCommit(clear);
}

async function deleteCategory(storeId, userId, id) {
    return withStore(storeId, userId, async ({ before, transaction, WaCategory }) => {
        const row = before.byId.get(id);
        if (!row) throw new CategoryEditError(404, 'Category not found');
        const dropIds = new Set([id, ...before.childrenOf(id).map((c) => c.id)]);
        await WaCategory.destroy({ where: { id: [...dropIds], storeId }, transaction });
        // Close the gap, so positions match the order of the store's name lists
        const rest = siblingsOf(before, row.parentId).filter((r) => r.id !== id);
        await setPositions(storeId, rest.map((r, i) => ({ id: r.id, position: i, was: r.position })), transaction);
        return { dropIds, response: { id } };
    });
}

async function reorderCategories(storeId, userId, { parentId = null, ids } = {}) {
    if (!Array.isArray(ids) || ids.some((x) => typeof x !== 'string')) throw new CategoryEditError(400, 'ids must be a list');
    return withStore(storeId, userId, async ({ before, transaction }) => {
        const siblings = siblingsOf(before, parentId || null);
        const current = new Set(siblings.map((r) => r.id));
        if (ids.length !== current.size || new Set(ids).size !== ids.length || ids.some((x) => !current.has(x))) {
            throw new CategoryEditError(409, 'The category list changed. Reload the page and try again.', 'stale_order');
        }
        await setPositions(storeId, ids.map((cid, i) => ({ id: cid, position: i, was: before.byId.get(cid).position })), transaction);
        return {};
    });
}

async function readCategories(storeId, userId) {
    const { WaStore, WaProduct, WaCategory } = models();
    const store = await WaStore.findOne({ where: { id: storeId, userId }, attributes: ['id', 'categoryIdsSyncedAt'] });
    if (!store) throw new CategoryEditError(404, 'Store not found');
    if (!store.categoryIdsSyncedAt) return { converted: false };
    const idx = buildCategoryIndex(await loadRows(WaCategory, storeId));
    const products = await WaProduct.findAll({ where: { storeId }, attributes: PRODUCT_ATTRS, raw: true });
    return { converted: true, tree: treeOf(idx), counts: countProducts(products) };
}

module.exports = {
    CategoryEditError,
    createCategory, updateCategory, deleteCategory, reorderCategories, readCategories,
    // pure, for tests
    readFields, rewriteSavedNames, nameFieldsFromRows, productNameUpdates, countProducts, parseCategoryLink,
};
