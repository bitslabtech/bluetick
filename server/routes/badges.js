const express = require('express');
const auth = require('../middleware/auth');
const { getBadges } = require('../services/badgeCounts');

const router = express.Router();

/**
 * GET /api/badges — every sidebar count for the signed-in user in one reply (database plan,
 * Phase 4.2). The web app reads it once on load, again when the socket says `badges_changed`,
 * and every 5 minutes as a fallback while the tab is visible.
 *   members: { chat, store: { orders, customers, abandonedCarts, total, stores: { <id>: {...} } }, support: { count, roadmapCount } }
 *   admins:  { support: { count, roadmapCount }, contact, purchases }
 */
router.get('/', auth, async (req, res) => {
    try {
        res.json(await getBadges(req.user));
    } catch (err) {
        console.error('[BADGES] Error:', err.message);
        res.status(500).json({ error: 'Server Error' });
    }
});

module.exports = router;
