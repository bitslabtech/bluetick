const express = require('express');
const router = express.Router();
const crypto = require('crypto');
const MetaAdCampaign = require('../models/MetaAdCampaign');

// GET /api/meta-ads-webhook - Verification
router.get('/', (req, res) => {
    const mode = req.query['hub.mode'];
    const token = req.query['hub.verify_token'];
    const challenge = req.query['hub.challenge'];

    const verifyToken = process.env.WEBHOOK_VERIFY_TOKEN; 

    if (mode && token) {
        if (mode === 'subscribe' && token === verifyToken) {
            console.log('META ADS WEBHOOK VERIFIED');
            res.status(200).send(challenge);
        } else {
            res.sendStatus(403);
        }
    } else {
        res.sendStatus(400);
    }
});

// Verify Meta's X-Hub-Signature-256 HMAC on the raw request body.
// Meta signs every webhook POST with sha256=HMAC-SHA256(rawBody, appSecret). This is the
// only authentication these cookieless, cross-origin POSTs carry (CSRF is correctly skipped
// for this path), so an unsigned or wrongly-signed request must be rejected.
function verifyMetaSignature(req, res, next) {
    const signature = req.headers['x-hub-signature-256'];
    if (!signature) {
        console.warn('[META ADS WEBHOOK] No signature provided');
        return res.sendStatus(403);
    }

    const secret = process.env.FB_CLIENT_SECRET;
    if (!secret) {
        console.warn('[META ADS WEBHOOK] FB_CLIENT_SECRET is not configured!');
        return res.sendStatus(500);
    }

    const expectedSig = 'sha256=' + crypto
        .createHmac('sha256', secret)
        .update(req.rawBody || JSON.stringify(req.body))
        .digest('hex');

    // Length-guard before timingSafeEqual: it throws a RangeError on a length mismatch,
    // which would otherwise surface as a 500 instead of a clean 403 for a bad signature.
    const sigBuf = Buffer.from(signature);
    const expBuf = Buffer.from(expectedSig);
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
        console.warn('[META ADS WEBHOOK] Invalid signature');
        return res.sendStatus(403);
    }

    next();
}

// POST /api/meta-ads-webhook
router.post('/', verifyMetaSignature, async (req, res) => {
    try {
        // Do not log the full payload — it can contain lead PII. Log only the object type.
        console.log('[META ADS WEBHOOK] Received payload for object:', req.body?.object);
        
        const { object, entry } = req.body;
        
        if (object === 'page' || object === 'application') {
            for (const ent of entry) {
                if (ent.changes) {
                    for (const change of ent.changes) {
                        if (change.field === 'ad_campaign_delivery' || change.field === 'ad_delivery') {
                            console.log('[META ADS WEBHOOK] Delivery update field:', change.field);
                            // Process delivery status updates if applicable
                        }
                    }
                }
            }
        }
        
        res.sendStatus(200);
    } catch (error) {
        console.error('[META ADS WEBHOOK ERROR]', error);
        res.sendStatus(500);
    }
});

module.exports = router;
