/**
 * Store Quotations — mounted at /api/wastore/:storeId/quotations
 *
 * Access: anyone with Online store access (owner, or a team member whose custom permissions
 * include menu_wastore; same rule as the web sidebar). Every request is limited to one
 * store the signed-in account owns: a store or quotation outside it answers 404, never 403,
 * so the response does not confirm it exists.
 */
const express = require('express');
const { Op } = require('sequelize');
const { sequelize } = require('../config/database');
const auth = require('../middleware/auth');
const WaStore = require('../models/WaStore');
const WaQuotation = require('../models/WaQuotation');
const { calculateQuotation } = require('../utils/quotationTotals');

const router = express.Router({ mergeParams: true });

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const STATUSES = ['draft', 'sent', 'accepted', 'rejected', 'expired', 'converted'];
const SETTABLE_STATUSES = ['draft', 'sent', 'accepted', 'rejected', 'expired']; // converted: set by "convert to order" (later)
const MAX_ITEMS = 200;
const TIME_ZONE = 'Asia/Kolkata';

class InputError extends Error { }

// ── Dates (store-local calendar days) ───────────────────────────────────────
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: TIME_ZONE }); // YYYY-MM-DD
const isDate = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`));
const addDays = (ymd, days) => {
    const d = new Date(`${ymd}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + days);
    return d.toISOString().slice(0, 10);
};

// ── Settings ────────────────────────────────────────────────────────────────
const SETTING_FIELDS = {
    title: 60, prefix: 12, terms: 5000, logo: 1000, businessName: 200, address: 500, state: 80, phone: 40, email: 120, gstin: 20,
};
const SETTING_FLAGS = ['roundOff', 'showHsn', 'showAmountInWords', 'pricesIncludeTax'];

/** Stored settings with empty fields filled from the store's own details. */
function resolveConfig(store) {
    const s = store.quotationConfig || {};
    const tc = store.taxConfig || {};
    const pick = (v, fallback) => (v !== undefined && v !== null && String(v).trim() !== '' ? v : fallback);
    return {
        title: pick(s.title, 'Quotation'),
        prefix: pick(s.prefix, 'QT-'),
        validityDays: Number.isInteger(s.validityDays) ? s.validityDays : 15,
        terms: pick(s.terms, ''),
        logo: pick(s.logo, store.logo || ''),
        businessName: pick(s.businessName, tc.sellerLegalName || store.name || ''),
        address: pick(s.address, tc.sellerAddress || [store.address, store.city, store.pincode].filter(Boolean).join(', ')),
        state: pick(s.state, tc.sellerState || store.state || ''),
        phone: pick(s.phone, store.phone || store.whatsappNumber || ''),
        email: pick(s.email, store.email || ''),
        gstin: pick(s.gstin, tc.sellerGstin || ''),
        roundOff: s.roundOff !== undefined ? !!s.roundOff : true,
        showHsn: !!s.showHsn,
        showAmountInWords: s.showAmountInWords !== undefined ? !!s.showAmountInWords : true,
        pricesIncludeTax: s.pricesIncludeTax !== undefined ? !!s.pricesIncludeTax : !!tc.taxInclusive,
    };
}

function normalizeSettings(body = {}) {
    const out = {};
    for (const [key, max] of Object.entries(SETTING_FIELDS)) {
        if (body[key] === undefined) continue;
        if (body[key] !== null && typeof body[key] !== 'string') throw new InputError(`${key} must be text`);
        out[key] = String(body[key] || '').trim().slice(0, max);
    }
    for (const key of SETTING_FLAGS) if (body[key] !== undefined) out[key] = !!body[key];
    if (body.validityDays !== undefined) {
        const n = Number(body.validityDays);
        if (!Number.isInteger(n) || n < 0 || n > 365) throw new InputError('Validity must be 0–365 days');
        out.validityDays = n;
    }
    return out;
}

// ── Quotation input ─────────────────────────────────────────────────────────
const text = (v, max) => (v === undefined || v === null ? '' : String(v).trim().slice(0, max));

function numberIn(v, { min, max, field, integer = false, exclusiveMin = false }) {
    const n = Number(v);
    if (v === '' || v === null || v === undefined || !Number.isFinite(n)) throw new InputError(`${field} must be a number`);
    if ((exclusiveMin ? n <= min : n < min) || n > max) throw new InputError(`${field} is out of range`);
    if (integer && !Number.isInteger(n)) throw new InputError(`${field} must be a whole number`);
    return n;
}

function normalizeItems(items) {
    if (!Array.isArray(items) || items.length === 0) throw new InputError('Add at least one line item');
    if (items.length > MAX_ITEMS) throw new InputError(`A quotation can have at most ${MAX_ITEMS} lines`);
    return items.map((it, i) => {
        const row = `Line ${i + 1}`;
        if (!it || typeof it !== 'object') throw new InputError(`${row} is invalid`);
        const name = text(it.name, 200);
        if (!name) throw new InputError(`${row}: description is required`);
        return {
            productId: typeof it.productId === 'string' && UUID_RE.test(it.productId) ? it.productId : null,
            name,
            sku: text(it.sku, 60),
            hsn: text(it.hsn, 20),
            description: text(it.description, 500),
            unit: text(it.unit, 20),
            qty: numberIn(it.qty, { min: 0, max: 1e7, field: `${row}: quantity`, exclusiveMin: true }),
            rate: numberIn(it.rate ?? 0, { min: 0, max: 1e10, field: `${row}: rate` }),
            discountPct: numberIn(it.discountPct ?? 0, { min: 0, max: 100, field: `${row}: discount` }),
            gstRate: numberIn(it.gstRate ?? 0, { min: 0, max: 100, field: `${row}: GST rate` }),
        };
    });
}

function normalizeCustomer(c = {}) {
    if (typeof c !== 'object' || c === null) c = {};
    const customer = {
        name: text(c.name, 200),
        phone: text(c.phone, 40),
        email: text(c.email, 120),
        address: text(c.address, 500),
        state: text(c.state, 80),
        gstin: text(c.gstin, 20).toUpperCase(),
    };
    if (!customer.name) throw new InputError('Customer name is required');
    return customer;
}

/**
 * Builds the saved fields from the request, on top of the existing quotation (for updates)
 * and the store's settings. Totals are always recalculated here.
 */
function buildQuotationFields(body, config, existing = null) {
    const prev = existing ? existing.get({ plain: true }) : {};
    const has = (k) => body[k] !== undefined;

    const customer = has('customer') ? normalizeCustomer(body.customer) : (existing ? prev.customer : normalizeCustomer({}));
    const items = has('items') ? normalizeItems(body.items) : prev.items;
    if (!existing && !has('items')) normalizeItems([]); // throws "Add at least one line item"

    let supplyType = has('supplyType') ? body.supplyType : prev.supplyType;
    if (!supplyType || supplyType === 'auto') {
        const seller = (config.state || '').trim().toLowerCase();
        const buyer = (customer.state || '').trim().toLowerCase();
        supplyType = seller && buyer && seller !== buyer ? 'inter' : 'intra';
    }
    if (!['intra', 'inter'].includes(supplyType)) throw new InputError('Supply type must be intra or inter');

    const pricesIncludeTax = has('pricesIncludeTax') ? !!body.pricesIncludeTax : (existing ? prev.pricesIncludeTax : config.pricesIncludeTax);
    const applyRoundOff = has('applyRoundOff') ? !!body.applyRoundOff : (existing ? prev.applyRoundOff : config.roundOff);

    const issueDate = has('issueDate') ? body.issueDate : (prev.issueDate || today());
    if (!isDate(issueDate)) throw new InputError('Issue date must be YYYY-MM-DD');
    let validUntil = has('validUntil') ? (body.validUntil || null) : (existing ? prev.validUntil : addDays(issueDate, config.validityDays));
    if (validUntil !== null && !isDate(validUntil)) throw new InputError('Valid until must be YYYY-MM-DD');
    if (validUntil && validUntil < issueDate) throw new InputError('Valid until cannot be before the issue date');

    const totals = calculateQuotation({ items, supplyType, pricesIncludeTax, roundOff: applyRoundOff });

    return {
        storeCustomerId: has('storeCustomerId') ? (typeof body.storeCustomerId === 'string' && UUID_RE.test(body.storeCustomerId) ? body.storeCustomerId : null) : (prev.storeCustomerId || null),
        customer,
        items: totals.items,
        supplyType,
        pricesIncludeTax,
        applyRoundOff,
        issueDate,
        validUntil,
        notes: has('notes') ? text(body.notes, 2000) : (existing ? prev.notes : ''),
        terms: has('terms') ? text(body.terms, 5000) : (existing ? prev.terms : config.terms),
        subtotal: totals.subtotal,
        discountTotal: totals.discountTotal,
        taxTotal: totals.taxTotal,
        taxBreakup: totals.taxBreakup,
        roundOff: totals.roundOff,
        grandTotal: totals.grandTotal,
    };
}

/**
 * Every line must be a product from this store's catalog: its name and SKU are taken from
 * the catalog (the rate, quantity, unit, discount and GST stay as entered, so prices can be
 * negotiated). Customer links to another store's customers are dropped.
 */
async function applyCatalog(fields, store, { checkItems = true } = {}) {
    const WaProduct = require('../models/WaProduct');
    const StoreCustomer = require('../models/StoreCustomer');
    const productIds = checkItems ? [...new Set(fields.items.map((i) => i.productId).filter(Boolean))] : [];
    const products = productIds.length
        ? await WaProduct.findAll({ where: { id: productIds, storeId: store.id }, attributes: ['id', 'name', 'sku'] })
        : [];
    const byId = new Map(products.map((p) => [p.id, p]));
    if (checkItems) fields.items = fields.items.map((item, i) => {
        const product = item.productId && byId.get(item.productId);
        if (!product) throw new InputError(`Line ${i + 1}: pick this item from your catalog (add it to Products first if it is missing)`);
        return { ...item, name: product.name, sku: product.sku || '' };
    });
    if (fields.storeCustomerId) {
        const customer = await StoreCustomer.findOne({ where: { id: fields.storeCustomerId, storeId: store.id }, attributes: ['id'] });
        if (!customer) fields.storeCustomerId = null;
    }
    return fields;
}

/** Creates a quotation with the store's next number. The store row lock serialises numbering. */
async function createWithNextNumber(store, config, fields, createdBy) {
    return sequelize.transaction(async (transaction) => {
        await WaStore.findOne({ where: { id: store.id }, attributes: ['id'], lock: transaction.LOCK.UPDATE, transaction });
        const max = await WaQuotation.max('seq', { where: { storeId: store.id }, paranoid: false, transaction });
        const seq = (Number(max) || 0) + 1;
        return WaQuotation.create({
            ...fields,
            storeId: store.id,
            createdBy,
            seq,
            number: `${config.prefix}${String(seq).padStart(4, '0')}`,
            status: 'draft',
            currency: store.currency || 'INR',
        }, { transaction });
    });
}

/** Sent or draft quotes past their validity date become expired. */
async function expireOverdue(storeId) {
    await WaQuotation.update(
        { status: 'expired' },
        { where: { storeId, status: { [Op.in]: ['draft', 'sent'] }, validUntil: { [Op.lt]: today() } } }
    );
}

const sendError = (res, err, fallback) => {
    if (err instanceof InputError) return res.status(400).json({ error: err.message });
    console.error(`[Quotations] ${fallback}:`, err);
    return res.status(500).json({ error: fallback });
};

// ── Access ──────────────────────────────────────────────────────────────────
router.use(auth);

router.use(async (req, res, next) => {
    try {
        const u = req.user;
        const isCustomMember = u.parentUserId && u.teamRole === 'custom' && !u.isAdmin;
        if (isCustomMember && !(u.teamPermissions || []).includes('menu_wastore')) {
            return res.status(403).json({ error: 'You do not have access to the Online store.' });
        }
        const { storeId } = req.params;
        if (!UUID_RE.test(storeId || '')) return res.status(404).json({ error: 'Store not found' });
        // req.user.id is the workspace owner for team members (see middleware/auth.js).
        const store = await WaStore.findOne({ where: { id: storeId, userId: u.id } });
        if (!store) return res.status(404).json({ error: 'Store not found' });
        req.store = store;
        req.quotationConfig = resolveConfig(store);
        next();
    } catch (err) {
        sendError(res, err, 'Failed to load store');
    }
});

async function loadQuotation(req, res) {
    const { quotationId } = req.params;
    if (!UUID_RE.test(quotationId || '')) { res.status(404).json({ error: 'Quotation not found' }); return null; }
    const q = await WaQuotation.findOne({ where: { id: quotationId, storeId: req.store.id } });
    if (!q) { res.status(404).json({ error: 'Quotation not found' }); return null; }
    return q;
}

// ── Settings ────────────────────────────────────────────────────────────────
router.get('/settings', (req, res) => {
    res.json({ settings: req.store.quotationConfig || {}, effective: req.quotationConfig });
});

router.put('/settings', async (req, res) => {
    try {
        const next = { ...(req.store.quotationConfig || {}), ...normalizeSettings(req.body) };
        await req.store.update({ quotationConfig: next });
        res.json({ settings: next, effective: resolveConfig(req.store) });
    } catch (err) {
        sendError(res, err, 'Failed to save quotation settings');
    }
});

// ── Store customers (for the customer picker) ───────────────────────────────
// The store's own customers, with their default saved address filled in.
router.get('/customers', async (req, res) => {
    try {
        const StoreCustomer = require('../models/StoreCustomer');
        const where = { storeId: req.store.id };
        const q = text(req.query.search, 100);
        if (q) {
            const like = `%${q.replace(/[\\%_]/g, (m) => `\\${m}`)}%`;
            where[Op.or] = [{ name: { [Op.iLike]: like } }, { email: { [Op.iLike]: like } }, { phone: { [Op.iLike]: like } }];
        }
        const rows = await StoreCustomer.findAll({
            where,
            attributes: ['id', 'name', 'email', 'phone', 'savedAddresses'],
            order: [['updatedAt', 'DESC']],
            limit: 10,
        });
        res.json({
            customers: rows.map((c) => {
                const list = Array.isArray(c.savedAddresses) ? c.savedAddresses : [];
                const a = list.find((x) => x && x.isDefault) || list[0] || {};
                const phone = c.phone || a.phone || '';
                return {
                    id: c.id,
                    name: c.name || a.name || '',
                    email: c.email || '',
                    // Store customer phones are saved as digits with the country code (919876543210).
                    phone: /^\d{11,15}$/.test(phone) ? `+${phone}` : phone,
                    address: [a.address, a.city, a.pincode].filter(Boolean).join(', '),
                    state: a.state || '',
                };
            }),
        });
    } catch (err) {
        sendError(res, err, 'Failed to load customers');
    }
});

// ── List ────────────────────────────────────────────────────────────────────
router.get('/', async (req, res) => {
    try {
        await expireOverdue(req.store.id);
        const page = Math.max(1, parseInt(req.query.page, 10) || 1);
        const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 20));
        const where = { storeId: req.store.id };

        if (STATUSES.includes(req.query.status)) where.status = req.query.status;
        if (isDate(req.query.from) || isDate(req.query.to)) {
            where.issueDate = {};
            if (isDate(req.query.from)) where.issueDate[Op.gte] = req.query.from;
            if (isDate(req.query.to)) where.issueDate[Op.lte] = req.query.to;
        }
        const q = text(req.query.q, 100);
        if (q) {
            const like = `%${q.replace(/[\\%_]/g, (m) => `\\${m}`)}%`;
            where[Op.or] = [
                { number: { [Op.iLike]: like } },
                sequelize.where(sequelize.json('customer.name'), { [Op.iLike]: like }),
                sequelize.where(sequelize.json('customer.phone'), { [Op.iLike]: like }),
            ];
        }

        const { rows, count } = await WaQuotation.findAndCountAll({
            where,
            attributes: ['id', 'number', 'status', 'customer', 'issueDate', 'validUntil', 'grandTotal', 'currency', 'createdAt', 'updatedAt'],
            order: [['createdAt', 'DESC']],
            limit,
            offset: (page - 1) * limit,
        });
        res.json({ quotations: rows, total: count, page, totalPages: Math.max(1, Math.ceil(count / limit)) });
    } catch (err) {
        sendError(res, err, 'Failed to load quotations');
    }
});

// ── Create ──────────────────────────────────────────────────────────────────
router.post('/', async (req, res) => {
    try {
        const fields = await applyCatalog(buildQuotationFields(req.body || {}, req.quotationConfig), req.store);
        const created = await createWithNextNumber(req.store, req.quotationConfig, fields, req.user.realId || req.user.id);
        res.status(201).json(created);
    } catch (err) {
        sendError(res, err, 'Failed to create quotation');
    }
});

// ── Detail ──────────────────────────────────────────────────────────────────
router.get('/:quotationId', async (req, res) => {
    try {
        await expireOverdue(req.store.id);
        const q = await loadQuotation(req, res);
        if (q) res.json(q);
    } catch (err) {
        sendError(res, err, 'Failed to load quotation');
    }
});

// ── Update ──────────────────────────────────────────────────────────────────
router.patch('/:quotationId', async (req, res) => {
    try {
        const q = await loadQuotation(req, res);
        if (!q) return;
        const fields = await applyCatalog(buildQuotationFields(req.body || {}, req.quotationConfig, q), req.store, { checkItems: req.body?.items !== undefined });
        // An expired quote whose validity was moved forward is live again.
        if (q.status === 'expired' && fields.validUntil && fields.validUntil >= today()) fields.status = 'draft';
        await q.update(fields);
        res.json(q);
    } catch (err) {
        sendError(res, err, 'Failed to update quotation');
    }
});

// ── Status ──────────────────────────────────────────────────────────────────
router.patch('/:quotationId/status', async (req, res) => {
    try {
        const { status } = req.body || {};
        if (!SETTABLE_STATUSES.includes(status)) return res.status(400).json({ error: 'Invalid status' });
        const q = await loadQuotation(req, res);
        if (!q) return;
        await q.update({ status });
        res.json(q);
    } catch (err) {
        sendError(res, err, 'Failed to update status');
    }
});

// ── Duplicate ───────────────────────────────────────────────────────────────
router.post('/:quotationId/duplicate', async (req, res) => {
    try {
        const q = await loadQuotation(req, res);
        if (!q) return;
        const src = q.get({ plain: true });
        const issueDate = today();
        const fields = buildQuotationFields({
            customer: src.customer,
            items: src.items,
            supplyType: src.supplyType,
            pricesIncludeTax: src.pricesIncludeTax,
            applyRoundOff: src.applyRoundOff,
            issueDate,
            validUntil: addDays(issueDate, req.quotationConfig.validityDays),
            notes: src.notes,
            terms: src.terms,
            storeCustomerId: src.storeCustomerId,
        }, req.quotationConfig);
        await applyCatalog(fields, req.store);
        const created = await createWithNextNumber(req.store, req.quotationConfig, fields, req.user.realId || req.user.id);
        res.status(201).json(created);
    } catch (err) {
        sendError(res, err, 'Failed to duplicate quotation');
    }
});

// ── Delete (soft) ───────────────────────────────────────────────────────────
router.delete('/:quotationId', async (req, res) => {
    try {
        const q = await loadQuotation(req, res);
        if (!q) return;
        await q.destroy();
        res.json({ success: true });
    } catch (err) {
        sendError(res, err, 'Failed to delete quotation');
    }
});

// ── PDF ─────────────────────────────────────────────────────────────────────
router.get('/:quotationId/pdf', async (req, res) => {
    try {
        const q = await loadQuotation(req, res);
        if (!q) return;
        const { buildQuotationPdf } = require('../utils/quotationPdf');
        const { loadLogoDataUrl } = require('../utils/quotationLogo');
        const logo = await loadLogoDataUrl(req.quotationConfig.logo);
        const pdf = await buildQuotationPdf(q.get({ plain: true }), req.quotationConfig, logo);
        const base = [q.number, q.customer?.name].filter(Boolean).join('-').replace(/[^A-Za-z0-9._-]+/g, '-').replace(/-+/g, '-').slice(0, 80) || 'quotation';
        res.set({
            'Content-Type': 'application/pdf',
            'Content-Disposition': `${req.query.inline === '1' ? 'inline' : 'attachment'}; filename="${base}.pdf"`,
            'Cache-Control': 'private, no-store',
        });
        res.send(pdf);
    } catch (err) {
        sendError(res, err, 'Failed to generate PDF');
    }
});

module.exports = router;
module.exports._internal = { resolveConfig, buildQuotationFields, normalizeSettings, InputError };
