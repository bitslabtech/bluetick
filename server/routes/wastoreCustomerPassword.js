/**
 * Store owner sets a new login password for one of their store's customers.
 * Mounted at /api/wastore/:storeId/customers (before the main /api/wastore router).
 *
 * POST /:customerId/reset-password  { password }
 *
 * - Only the workspace owner or a team admin may do this (other team members get 403).
 * - The store must belong to req.user, and the customer to that store; anything else is 404.
 * - Only customers who already sign in with a password (not WhatsApp-code-only accounts).
 * - Hashed exactly like storefront sign-up (bcrypt, cost 10); same 6-character minimum.
 * - Signs the customer out everywhere: passwordChangedAt makes older storefront tokens
 *   invalid (see middleware/storeCustomerAuth.js), and pending reset links are cleared.
 * - The password is never returned or logged.
 */
const express = require('express');
const rateLimit = require('express-rate-limit');
const bcrypt = require('bcryptjs');
const auth = require('../middleware/auth');
const WaStore = require('../models/WaStore');
const StoreCustomer = require('../models/StoreCustomer');

const router = express.Router({ mergeParams: true });

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MIN_LENGTH = 6;   // same as storefront sign-up (routes/storeCustomerAuth.js)
const MAX_BYTES = 72;   // bcrypt ignores everything past 72 bytes, so refuse longer ones

// Per signed-in person (not per IP): 10 resets per 15 minutes.
const resetLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 10,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: (req) => `store-customer-pw:${req.user.realId || req.user.id}`,
    message: { error: 'Too many password resets. Please wait a few minutes and try again.' },
});

const canManage = (u) => !u.parentUserId || u.teamRole === 'admin' || u.isAdmin;

router.post('/:customerId/reset-password', auth, resetLimiter, async (req, res) => {
    try {
        if (!canManage(req.user)) {
            return res.status(403).json({ error: 'Only the account owner or an admin can reset customer passwords.' });
        }

        const { storeId, customerId } = req.params;
        if (!UUID_RE.test(storeId || '')) return res.status(404).json({ error: 'Store not found' });
        if (!UUID_RE.test(customerId || '')) return res.status(404).json({ error: 'Customer not found' });

        const { password } = req.body || {};
        if (typeof password !== 'string' || password.length < MIN_LENGTH) {
            return res.status(400).json({ error: `Password must be at least ${MIN_LENGTH} characters.` });
        }
        if (Buffer.byteLength(password, 'utf8') > MAX_BYTES) {
            return res.status(400).json({ error: `Password is too long (at most ${MAX_BYTES} characters).` });
        }

        // Same ownership rule as checkStoreOwnership in routes/wastore.js
        const store = await WaStore.findOne({ where: { id: storeId, userId: req.user.id } });
        if (!store) return res.status(404).json({ error: 'Store not found' });

        const customer = await StoreCustomer.findOne({ where: { id: customerId, storeId: store.id } });
        if (!customer) return res.status(404).json({ error: 'Customer not found' });

        if (!customer.password) {
            return res.status(400).json({
                error: 'This customer signs in with a WhatsApp code and has no password to reset.',
                code: 'no_password_login',
            });
        }

        customer.password = await bcrypt.hash(password, 10);
        customer.resetToken = null;
        customer.resetTokenExpiry = null;
        customer.passwordChangedAt = new Date();
        await customer.save();

        return res.json({ message: 'Password updated. The customer has been signed out on all devices.' });
    } catch (err) {
        // Log only the message: the request body holds the password
        console.error('[WaStore] Reset customer password error:', err.message);
        return res.status(500).json({ error: 'Failed to reset password' });
    }
});

module.exports = router;
