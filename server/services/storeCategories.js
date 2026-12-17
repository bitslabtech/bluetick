/**
 * Store categories with fixed ids (WaCategory): the only source of truth now (database plan,
 * step 3). A product's category / subCategories names are never stored; a reply recomputes them
 * fresh from the rows (projectStoreCategories / projectProductCategories). Writes resolve a name
 * straight to a row's id (resolveCategoryIds) instead of writing the name and syncing afterward.
 *
 * planStore / diffStore / syncStore are the stage-1 name-based conversion machinery, from when a
 * store's categories still lived in its name fields. The only store they still run for is a
 * brand-new one (routes/wastore.js, store creation) -- never one with real name data any more, so
 * they always see an empty plan and just create the (empty) WaCategory rows for it:
 *   planStore(store, products)          what the rows should be (pure)
 *   diffStore(plan, rows, products)     what to create, update, delete and relink (pure)
 *   syncStore(storeId, { apply, force }) read, diff and (with apply) write in one transaction
 *
 * Names that differ only in letter case or spaces ("Honey", "honey", "Honey ") are one category:
 * the first spelling in the store's list wins.
 */
const crypto = require('crypto');

const SEP = '\u0000';

const parseJson = (v, fallback) => {
    if (v === null || v === undefined) return fallback;
    if (typeof v === 'string') {
        try { return JSON.parse(v); } catch { return fallback; }
    }
    return v;
};

const cleanName = (s) => (typeof s === 'string' ? s.trim() : '');
const keyOf = (s) => cleanName(s).normalize('NFC').replace(/\s+/g, ' ').toLowerCase();

const slugify = (name) => {
    // Latin accents go (é -> e); other scripts keep their vowel signs (\p{M}), e.g. Hindi मसाले
    const s = cleanName(name).normalize('NFKD').replace(/[̀-ͯ]/g, '')
        .toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').normalize('NFC');
    return s.slice(0, 80) || 'category';
};

const uniqueSlug = (base, taken) => {
    let slug = base;
    for (let n = 2; taken.has(slug); n += 1) slug = `${base}-${n}`;
    taken.add(slug);
    return slug;
};

const str = (v) => (typeof v === 'string' && v.trim() ? v : null);

/**
 * @param {object} store    WaStore (or plain object) with the name-based category fields
 * @param {Array}  products [{ id, category, subCategories }]
 * @returns {{ categories: Map, subcategories: Map, links: Map, report: object }}
 *   categories: key -> { key, name, image, description, metaTitle, metaDesc, hidden, position, source, variants }
 *   subcategories: parentKey + SEP + key -> { key, parentKey, name, ..., position, source, variants }
 *   links: productId -> { categoryKey | null, subKeys: [] }   (sub keys are full parentKey+SEP+key)
 */
const planStore = (store, products = []) => {
    const list = parseJson(store.categories, []);
    const images = parseJson(store.categoryImages, {}) || {};
    const hiddenList = parseJson(store.hiddenCategories, []) || [];
    const details = parseJson(store.categoryDetails, {}) || {};
    const subMap = parseJson(store.subcategories, {}) || {};

    const categories = new Map();
    const subcategories = new Map();
    const links = new Map();
    const report = {
        merged: [],               // [{ name, variants: [...] }]  names joined into one category
        fromProducts: [],         // categories only found on products
        subsFromProducts: [],     // [{ category, name }] subcategories only found on products
        staleSubcategoryParents: [], // subcategory lists whose parent category no longer exists
        productsWithSubsButNoCategory: 0,
    };
    const hidden = new Set((Array.isArray(hiddenList) ? hiddenList : []).filter((h) => typeof h === 'string'));

    const addCategory = (rawName, source) => {
        const name = cleanName(rawName);
        if (!name) return null;
        const key = keyOf(name);
        const existing = categories.get(key);
        if (existing) {
            if (!existing.variants.includes(rawName)) existing.variants.push(rawName);
            // A later spelling fills in what the first one is missing
            existing.image = existing.image || str(images[rawName]);
            const d = details[rawName] || {};
            existing.description = existing.description || str(d.description);
            existing.metaTitle = existing.metaTitle || str(d.metaTitle);
            existing.metaDesc = existing.metaDesc || str(d.metaDesc);
            return existing;
        }
        const d = (details[rawName] && typeof details[rawName] === 'object') ? details[rawName] : {};
        const row = {
            key, name, source, variants: [rawName], position: categories.size,
            image: str(images[rawName]),
            description: str(d.description), metaTitle: str(d.metaTitle), metaDesc: str(d.metaDesc),
            hidden: hidden.has(rawName),
        };
        categories.set(key, row);
        return row;
    };

    const addSub = (parent, rawSub, source) => {
        const isObj = rawSub && typeof rawSub === 'object';
        const rawName = isObj ? rawSub.name : rawSub;
        const name = cleanName(rawName);
        if (!name) return null;
        const full = parent.key + SEP + keyOf(name);
        const existing = subcategories.get(full);
        if (existing) {
            if (!existing.variants.includes(rawName)) existing.variants.push(rawName);
            if (isObj) {
                existing.image = existing.image || str(rawSub.image);
                existing.description = existing.description || str(rawSub.description);
                existing.metaTitle = existing.metaTitle || str(rawSub.metaTitle);
                existing.metaDesc = existing.metaDesc || str(rawSub.metaDesc);
            }
            return existing;
        }
        const siblings = [...subcategories.values()].filter((s) => s.parentKey === parent.key).length;
        const row = {
            key: full, parentKey: parent.key, name, source, variants: [rawName], position: siblings,
            image: isObj ? str(rawSub.image) : null,
            description: isObj ? str(rawSub.description) : null,
            metaTitle: isObj ? str(rawSub.metaTitle) : null,
            metaDesc: isObj ? str(rawSub.metaDesc) : null,
            hidden: false,
        };
        subcategories.set(full, row);
        return row;
    };

    // 1. The owner's list, in order
    (Array.isArray(list) ? list : []).forEach((n) => { if (typeof n === 'string') addCategory(n, 'list'); });
    // 2. Categories that only exist on products
    for (const p of products) {
        const before = categories.size;
        const row = addCategory(p.category, 'products');
        if (row && categories.size > before) report.fromProducts.push(row.name);
    }
    // 3. The owner's subcategory lists
    if (subMap && typeof subMap === 'object' && !Array.isArray(subMap)) {
        for (const [parentName, subs] of Object.entries(subMap)) {
            const parent = categories.get(keyOf(parentName));
            if (!parent) {
                if (Array.isArray(subs) && subs.length) report.staleSubcategoryParents.push(parentName);
                continue;
            }
            (Array.isArray(subs) ? subs : []).forEach((s) => addSub(parent, s, 'list'));
        }
    }
    // 4. Products: subcategories only found on products, and each product's links
    for (const p of products) {
        const parent = cleanName(p.category) ? categories.get(keyOf(p.category)) : null;
        const subNames = parseJson(p.subCategories, []);
        const subs = Array.isArray(subNames) ? subNames : [];
        const subKeys = [];
        if (parent) {
            for (const s of subs) {
                const before = subcategories.size;
                const row = addSub(parent, s, 'products');
                if (!row) continue;
                if (subcategories.size > before) report.subsFromProducts.push({ category: parent.name, name: row.name });
                if (!subKeys.includes(row.key)) subKeys.push(row.key);
            }
        } else if (subs.some((s) => cleanName(s))) {
            report.productsWithSubsButNoCategory += 1;
        }
        links.set(p.id, { categoryKey: parent ? parent.key : null, subKeys });
    }

    for (const c of categories.values()) {
        if (c.variants.length > 1) report.merged.push({ name: c.name, variants: c.variants });
    }
    for (const s of subcategories.values()) {
        if (s.variants.length > 1) report.merged.push({ name: `${categories.get(s.parentKey).name} › ${s.name}`, variants: s.variants });
    }
    return { categories, subcategories, links, report };
};

const ROW_FIELDS = ['name', 'image', 'description', 'metaTitle', 'metaDesc', 'hidden', 'position'];
const sameIds = (a, b) => JSON.stringify(a || []) === JSON.stringify(b || []);

/**
 * Compare a plan with the store's current WaCategory rows and products.
 * Existing rows are matched by name key (and parent), so they keep their id and slug.
 * @returns {{ creates: [], updates: [{ id, changes }], deletes: [ids], productUpdates: [{ id, categoryId, subCategoryIds }], idsByKey: Map }}
 */
const diffStore = (plan, rows = [], products = [], newId = () => crypto.randomUUID()) => {
    const top = rows.filter((r) => !r.parentId);
    const keyById = new Map(top.map((r) => [r.id, keyOf(r.name)]));
    const existingByKey = new Map();
    const deletes = [];
    for (const r of top) {
        const k = keyOf(r.name);
        if (existingByKey.has(k)) deletes.push(r.id); else existingByKey.set(k, r);
    }
    for (const r of rows.filter((x) => x.parentId)) {
        const parentKey = keyById.get(r.parentId);
        const k = parentKey === undefined ? null : parentKey + SEP + keyOf(r.name);
        if (k === null || existingByKey.has(k)) deletes.push(r.id); else existingByKey.set(k, r);
    }

    const creates = [];
    const updates = [];
    const idsByKey = new Map();
    const takenTop = new Set();
    const takenSub = new Map(); // parentKey -> Set
    const subTaken = (pk) => { if (!takenSub.has(pk)) takenSub.set(pk, new Set()); return takenSub.get(pk); };

    // Slugs of rows that stay are kept, so reserve them first
    for (const c of plan.categories.values()) { const r = existingByKey.get(c.key); if (r) takenTop.add(r.slug); }
    for (const s of plan.subcategories.values()) { const r = existingByKey.get(s.key); if (r) subTaken(s.parentKey).add(r.slug); }

    const upsert = (item, parentId, taken) => {
        const r = existingByKey.get(item.key);
        const values = {};
        ROW_FIELDS.forEach((f) => { values[f] = f === 'hidden' ? Boolean(item[f]) : (item[f] ?? null); });
        if (r) {
            existingByKey.delete(item.key);
            const changes = {};
            ROW_FIELDS.forEach((f) => {
                const current = f === 'hidden' ? Boolean(r[f]) : (r[f] ?? null);
                if (current !== values[f]) changes[f] = values[f];
            });
            // A subcategory under a duplicate parent row that is being removed moves to the kept one
            if (parentId && r.parentId !== parentId) changes.parentId = parentId;
            if (Object.keys(changes).length) updates.push({ id: r.id, changes });
            idsByKey.set(item.key, r.id);
            return r.id;
        }
        const id = newId();
        creates.push({ id, parentId, slug: uniqueSlug(slugify(item.name), taken), ...values });
        idsByKey.set(item.key, id);
        return id;
    };

    for (const c of plan.categories.values()) upsert(c, null, takenTop);
    for (const s of plan.subcategories.values()) upsert(s, idsByKey.get(s.parentKey), subTaken(s.parentKey));
    for (const r of existingByKey.values()) deletes.push(r.id);

    const productUpdates = [];
    for (const p of products) {
        const link = plan.links.get(p.id) || { categoryKey: null, subKeys: [] };
        const categoryId = link.categoryKey ? idsByKey.get(link.categoryKey) : null;
        const subCategoryIds = link.subKeys.map((k) => idsByKey.get(k));
        if ((p.categoryId || null) !== categoryId || !sameIds(parseJson(p.subCategoryIds, []), subCategoryIds)) {
            productUpdates.push({ id: p.id, categoryId, subCategoryIds });
        }
    }
    return { creates, updates, deletes, productUpdates, idsByKey };
};

/**
 * Products whose category or subcategory name is an old name or the slug of a category (not its
 * name in any spelling): the current names to save on them. `idx` is buildCategoryIndex(rows).
 */
const oldNameFixes = (products, idx) => {
    const fixes = [];
    if (!idx.rows.length) return fixes;
    const current = (r, n) => (r && keyOf(r.name) !== keyOf(n) ? r.name : n);
    for (const p of products) {
        if (!p.category) continue;
        const cat = idx.find(p.category);
        if (!cat) continue;
        const values = {};
        const name = current(cat, p.category);
        if (name !== p.category) values.category = name;
        const subs = parseJson(p.subCategories, []);
        if (Array.isArray(subs)) {
            const next = subs.map((n) => (typeof n === 'string' ? current(idx.find(n, cat.id), n) : n));
            if (JSON.stringify(next) !== JSON.stringify(subs)) values.subCategories = next;
        }
        if (Object.keys(values).length) fixes.push({ id: p.id, values });
    }
    return fixes;
};

// The name fields (categories, categoryImages, hiddenCategories, categoryDetails, subcategories,
// and WaProduct.category / subCategories below) are dropped (database plan, step 3 part 2): the
// only store this ever still runs for is a brand-new one (routes/wastore.js, store creation),
// which has none of them -- planStore/diffStore degrade to an empty plan exactly as they should.
const STORE_FIELDS = ['id', 'name', 'slug', 'categoryIdsSyncedAt'];

/**
 * Build or refresh one store's WaCategory rows and its products' ids.
 * @param {string} storeId
 * @param {object} opts
 *   apply  write the changes (default false: only report)
 *   force  also for a store not converted yet (the conversion command); otherwise such
 *          stores are skipped, so nothing converts before the dry run was reviewed
 * @returns {Promise<object>} summary with counts and the plan's report
 */
const syncStore = async (storeId, { apply = false, force = false } = {}) => {
    const { sequelize } = require('../config/database');
    const WaStore = require('../models/WaStore');
    const WaProduct = require('../models/WaProduct');
    const WaCategory = require('../models/WaCategory');

    const run = async (transaction) => {
        const store = await WaStore.findByPk(storeId, {
            attributes: STORE_FIELDS, transaction, ...(transaction ? { lock: transaction.LOCK.UPDATE } : {}),
        });
        if (!store) return { storeId, skipped: 'not found' };
        if (!force && !store.categoryIdsSyncedAt) return { storeId, skipped: 'not converted' };

        let products = await WaProduct.findAll({
            where: { storeId }, attributes: ['id', 'categoryId', 'subCategoryIds'],
            order: [['createdAt', 'ASC']], raw: true, transaction,
        });
        const rows = await WaCategory.findAll({ where: { storeId }, raw: true, transaction });
        // A product saved with a category's old name or slug (e.g. a product form opened before a
        // rename) belongs to that category, not to a new one with the old name
        const nameFixes = store.categoryIdsSyncedAt ? oldNameFixes(products, buildCategoryIndex(rows)) : [];
        if (nameFixes.length) {
            const fixed = new Map(nameFixes.map((f) => [f.id, f.values]));
            products = products.map((p) => (fixed.has(p.id) ? { ...p, ...fixed.get(p.id) } : p));
        }
        const plan = planStore(store, products);
        const diff = diffStore(plan, rows, products);

        if (apply) {
            for (const f of nameFixes) await WaProduct.update(f.values, { where: { id: f.id, storeId }, transaction });
            if (diff.deletes.length) await WaCategory.destroy({ where: { id: diff.deletes, storeId }, transaction });
            if (diff.creates.length) await WaCategory.bulkCreate(diff.creates.map((c) => ({ ...c, storeId })), { transaction });
            for (const u of diff.updates) await WaCategory.update(u.changes, { where: { id: u.id, storeId }, transaction });
            // Products with the same links are updated together
            const groups = new Map();
            for (const p of diff.productUpdates) {
                const k = JSON.stringify([p.categoryId, p.subCategoryIds]);
                if (!groups.has(k)) groups.set(k, { categoryId: p.categoryId, subCategoryIds: p.subCategoryIds, ids: [] });
                groups.get(k).ids.push(p.id);
            }
            for (const g of groups.values()) {
                await WaProduct.update({ categoryId: g.categoryId, subCategoryIds: g.subCategoryIds }, { where: { id: g.ids, storeId }, transaction });
            }
            if (!store.categoryIdsSyncedAt) await store.update({ categoryIdsSyncedAt: new Date() }, { transaction });
        }

        return {
            storeId, storeName: store.name, storeSlug: store.slug,
            alreadyConverted: Boolean(store.categoryIdsSyncedAt),
            products: products.length,
            categories: plan.categories.size,
            subcategories: plan.subcategories.size,
            create: diff.creates.length, update: diff.updates.length, delete: diff.deletes.length,
            relinkProducts: diff.productUpdates.length,
            renamedOnProducts: nameFixes.length,
            slugs: diff.creates.filter((c) => !c.parentId).map((c) => ({ name: c.name, slug: c.slug })),
            report: plan.report,
        };
    };

    return apply ? sequelize.transaction(run) : run(null);
};

/**
 * For save hooks: refresh a converted store and never fail the request that triggered it.
 * `force` also converts a store that is not converted yet: a new store starts on category ids from the day
 * it is created (routes/wastore.js). If that fails the store simply stays on names, as before.
 */
const syncStoreQuietly = async (storeId, { force = false } = {}) => {
    try {
        return await syncStore(storeId, { apply: true, force });
    } catch (err) {
        console.error('[storeCategories] Could not refresh category ids for store', storeId, '-', err.message);
        return null;
    }
};

// ── Reading by id (stage 2) ─────────────────────────────────────────────────
// For a converted store, WaCategory rows are the truth: names, images, hidden and SEO details
// come from them, and a product's category is the row its categoryId points to. Stores not
// converted yet get null and keep using the name fields exactly as before.

const aliasesOf = (r) => { const a = parseJson(r?.aliases, []); return Array.isArray(a) ? a.filter((x) => typeof x === 'string') : []; };

const byPosition = (a, b) => ((a.position || 0) - (b.position || 0)) || String(a.name).localeCompare(String(b.name));

/** Index over one store's rows: ordered top level, children, lookup by id or by a name/slug in a URL. */
const buildCategoryIndex = (rows = []) => {
    const byId = new Map(rows.map((r) => [r.id, r]));
    const top = rows.filter((r) => !r.parentId).sort(byPosition);
    const children = new Map();
    for (const r of rows) {
        if (!r.parentId || !byId.has(r.parentId)) continue;
        if (!children.has(r.parentId)) children.set(r.parentId, []);
        children.get(r.parentId).push(r);
    }
    children.forEach((list) => list.sort(byPosition));
    const childrenOf = (id) => children.get(id) || [];

    /** A category (or, with parentId, a subcategory) named in a URL or a saved link: exact name, then case/spaces, then slug, then an earlier name. */
    const find = (param, parentId = null) => {
        if (typeof param !== 'string' || !param.trim()) return null;
        const siblings = parentId ? childrenOf(parentId) : top;
        const k = keyOf(param);
        return siblings.find((r) => r.name === param)
            || siblings.find((r) => keyOf(r.name) === k)
            || siblings.find((r) => r.slug === param || r.slug === param.trim().toLowerCase())
            || siblings.find((r) => aliasesOf(r).some((a) => keyOf(a) === k))
            || null;
    };

    /** The product's category row: by id, or by its name if the id is missing (e.g. a sync failed). */
    const categoryOf = (product) => byId.get(product?.categoryId) || (product?.category ? find(product.category) : null);

    /** The product's subcategory rows, by id, or by name under its category if the ids are missing. */
    const subcategoriesOf = (product) => {
        const ids = parseJson(product?.subCategoryIds, []);
        if (Array.isArray(ids) && ids.length) return ids.map((id) => byId.get(id)).filter(Boolean);
        const parent = categoryOf(product);
        const names = parseJson(product?.subCategories, []);
        if (!parent || !Array.isArray(names)) return [];
        return names.map((n) => find(n, parent.id)).filter(Boolean);
    };

    return { rows, byId, top, childrenOf, find, categoryOf, subcategoriesOf };
};

/** The index for a converted store, or null. `store` needs id and categoryIdsSyncedAt. */
const loadCategoryIndex = async (store, { transaction } = {}) => {
    if (!store || !store.categoryIdsSyncedAt) return null;
    const WaCategory = require('../models/WaCategory');
    const rows = await WaCategory.findAll({ where: { storeId: store.id }, raw: true, transaction });
    return buildCategoryIndex(rows);
};

const nodeOf = (idx, r) => ({
    id: r.id, name: r.name, slug: r.slug,
    image: r.image || '', description: r.description || '', metaTitle: r.metaTitle || '', metaDesc: r.metaDesc || '',
    hidden: Boolean(r.hidden),
    aliases: aliasesOf(r),
    children: idx.childrenOf(r.id).map((c) => nodeOf(idx, c)),
});

/**
 * Rewrite a store's name-based category fields (plain object, e.g. store.toJSON()) from its rows,
 * in the same shapes the storefront already reads, and add categoryTree (ids and slugs).
 * Saved names that point at a category (featured categories, homepage collections) become its current name.
 */
const projectStoreCategories = (storeJson, idx) => {
    if (!idx) return storeJson;
    const top = idx.top;
    const details = (r) => (r.description || r.metaTitle || r.metaDesc
        ? { description: r.description || '', metaTitle: r.metaTitle || '', metaDesc: r.metaDesc || '' } : null);
    storeJson.categories = top.map((r) => r.name);
    storeJson.categoryImages = Object.fromEntries(top.filter((r) => r.image).map((r) => [r.name, r.image]));
    storeJson.hiddenCategories = top.filter((r) => r.hidden).map((r) => r.name);
    storeJson.categoryDetails = Object.fromEntries(top.filter(details).map((r) => [r.name, details(r)]));
    storeJson.subcategories = Object.fromEntries(top.filter((r) => idx.childrenOf(r.id).length).map((r) => [
        r.name,
        idx.childrenOf(r.id).map((c) => ({ name: c.name, image: c.image || '', description: c.description || '', metaTitle: c.metaTitle || '', metaDesc: c.metaDesc || '' })),
    ]));
    const rename = (list) => {
        const arr = parseJson(list, null);
        if (!Array.isArray(arr)) return list;
        return arr.map((n) => (typeof n === 'string' ? (idx.find(n)?.name || n) : n));
    };
    if (storeJson.featuredCategories !== undefined) storeJson.featuredCategories = rename(storeJson.featuredCategories);
    if (storeJson.homepageCollections !== undefined) storeJson.homepageCollections = rename(storeJson.homepageCollections);
    // Collection product order is saved under the collection's name
    const order = parseJson(storeJson.collectionProducts, null);
    if (order && typeof order === 'object' && !Array.isArray(order)) {
        const next = {};
        for (const [n, list] of Object.entries(order)) {
            const current = idx.find(n)?.name || n;
            if (!(current in next) || n === current) next[current] = list;
        }
        storeJson.collectionProducts = next;
    }
    storeJson.categoryTree = top.map((r) => nodeOf(idx, r));
    return storeJson;
};

/** Set a product's category and subCategories names (plain object) from its ids. */
const projectProductCategories = (productJson, idx) => {
    if (!idx || !productJson) return productJson;
    const cat = idx.categoryOf(productJson);
    if (cat) productJson.category = cat.name;
    const subs = idx.subcategoriesOf(productJson);
    if (subs.length) productJson.subCategories = subs.map((s) => s.name);
    return productJson;
};

// ── Writing by id directly (stage 3: stop writing the old name fields) ─────────────────────
// A product save (or a bulk category assignment) used to write the name the owner picked onto
// the product and let the whole-store sync notice it and create a row. This finds or creates the
// row for a name right away, under the store's own lock, and never touches the name columns.

/**
 * `categoryId` is for when the category itself didn't change and only the subcategories did: the
 * product's own categoryId is already the one true answer then, and no name is needed or read.
 * `category` (a name) is for when the owner picked or typed one, new or existing.
 *
 * @param {string} storeId
 * @param {{ category?: string, categoryId?: string, subCategories?: string[] }} names
 * @returns {Promise<{ categoryId: string|null, subCategoryIds: string[] }>}
 */
const resolveCategoryIds = async (storeId, { category, categoryId, subCategories = [] } = {}) => {
    const { sequelize } = require('../config/database');
    const WaStore = require('../models/WaStore');
    const WaCategory = require('../models/WaCategory');
    const name = cleanName(category);
    if (!name && !categoryId) return { categoryId: null, subCategoryIds: [] };

    return sequelize.transaction(async (transaction) => {
        // Locks the store row so two saves creating the same new category at once don't duplicate it
        await WaStore.findByPk(storeId, { attributes: ['id'], transaction, lock: transaction.LOCK.UPDATE });
        let rows = await WaCategory.findAll({ where: { storeId }, raw: true, transaction });
        let idx = buildCategoryIndex(rows);
        let top = name ? idx.find(name) : idx.byId.get(categoryId);
        if (!top && categoryId && !name) return { categoryId: null, subCategoryIds: [] }; // the category is gone
        if (!top) {
            const taken = new Set(rows.filter((r) => !r.parentId).map((r) => r.slug));
            const created = await WaCategory.create(
                { storeId, parentId: null, name, slug: uniqueSlug(slugify(name), taken), position: idx.top.length }, { transaction },
            );
            rows = [...rows, created.toJSON ? created.toJSON() : { ...created }];
            idx = buildCategoryIndex(rows);
            top = idx.byId.get(created.id);
        }
        const subCategoryIds = [];
        for (const raw of (Array.isArray(subCategories) ? subCategories : [])) {
            const subName = cleanName(raw);
            if (!subName) continue;
            let sub = idx.find(subName, top.id);
            if (!sub) {
                const taken = new Set(rows.filter((r) => r.parentId === top.id).map((r) => r.slug));
                const created = await WaCategory.create(
                    { storeId, parentId: top.id, name: subName, slug: uniqueSlug(slugify(subName), taken), position: idx.childrenOf(top.id).length },
                    { transaction },
                );
                rows = [...rows, created.toJSON ? created.toJSON() : { ...created }];
                idx = buildCategoryIndex(rows);
                sub = idx.byId.get(created.id);
            }
            if (!subCategoryIds.includes(sub.id)) subCategoryIds.push(sub.id);
        }
        return { categoryId: top.id, subCategoryIds };
    });
};

module.exports = {
    planStore, diffStore, syncStore, syncStoreQuietly, slugify, keyOf,
    buildCategoryIndex, loadCategoryIndex, projectStoreCategories, projectProductCategories,
    parseJson, aliasesOf, uniqueSlug, oldNameFixes, resolveCategoryIds,
};
