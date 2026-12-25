/**
 * Store owner edits categories by id (stores converted to category ids).
 * Mounted at /api/wastore/:storeId/categories, before the main /api/wastore router.
 *
 *   GET    /                  { converted, tree, counts }   (converted: false → use the name fields)
 *   POST   /                  { parentId?, name, image?, description?, metaTitle?, metaDesc?, hidden? }
 *   PUT    /order             { parentId?, ids }
 *   PATCH  /:categoryId       { name?, image?, description?, metaTitle?, metaDesc?, hidden? }
 *   DELETE /:categoryId       also its subcategories; its products become Uncategorized
 *
 * Same ownership rule as the store save (PUT /api/wastore/:id): the store must belong to req.user.
 * Edits return { tree, counts, store } so the screen can redraw without reloading. A store that
 * isn't converted yet gets 409 { code: 'not_converted' }. See services/storeCategoryEdits.js.
 */
const express = require('express');
const rateLimit = require('express-rate-limit');
const auth = require('../middleware/auth');
const { requireStoreAccess } = require('../middleware/storeAccess');
const edits = require('../services/storeCategoryEdits');

const router = express.Router({ mergeParams: true });

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Per signed-in person: plenty for reordering and editing, not for scripts
const editLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 60,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: (req) => `store-categories:${req.user.realId || req.user.id}`,
    message: { error: 'Too many changes at once. Please wait a moment and try again.' },
});

const checkIds = (req, res, next) => {
    // Not a store id (e.g. /api/wastore/public/...): leave the path to the main store router
    if (!UUID_RE.test(req.params.storeId || '')) return next('router');
    if (req.params.categoryId !== undefined && !UUID_RE.test(req.params.categoryId)) return res.status(404).json({ error: 'Category not found' });
    if (req.body?.parentId != null && (typeof req.body.parentId !== 'string' || !UUID_RE.test(req.body.parentId))) {
        return res.status(404).json({ error: 'Category not found' });
    }
    next();
};

const handle = (fn) => async (req, res) => {
    try {
        res.json(await fn(req));
    } catch (err) {
        if (err instanceof edits.CategoryEditError) {
            return res.status(err.status).json({ error: err.message, ...(err.code ? { code: err.code } : {}) });
        }
        console.error('[wastoreCategories]', req.method, req.originalUrl, '-', err.message);
        res.status(500).json({ error: 'Could not save categories' });
    }
};

router.get('/', checkIds, auth, requireStoreAccess, handle((req) => edits.readCategories(req.params.storeId, req.user.id)));
router.post('/', checkIds, auth, requireStoreAccess, editLimiter, handle((req) => edits.createCategory(req.params.storeId, req.user.id, req.body || {})));
router.put('/order', checkIds, auth, requireStoreAccess, editLimiter, handle((req) => edits.reorderCategories(req.params.storeId, req.user.id, req.body || {})));
router.patch('/:categoryId', checkIds, auth, requireStoreAccess, editLimiter, handle((req) => edits.updateCategory(req.params.storeId, req.user.id, req.params.categoryId, req.body || {})));
router.delete('/:categoryId', checkIds, auth, requireStoreAccess, editLimiter, handle((req) => edits.deleteCategory(req.params.storeId, req.user.id, req.params.categoryId)));

module.exports = router;
