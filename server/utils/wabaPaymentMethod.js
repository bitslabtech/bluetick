// Whether a WhatsApp Business Account has a payment method on Meta.
// GET /{waba-id}?fields=primary_funding_id,currency,status returns primary_funding_id once a card or a
// credit line is attached; without one the field is null or missing. Meta then delivers only free
// messages (service replies inside the free tier), and paid templates fail.
const axios = require('axios');
const { GRAPH_URL } = require('../config/metaGraph');

const TTL_MS = 10 * 60 * 1000;
const cache = new Map(); // wabaId -> { at, value }

/**
 * Returns { hasPaymentMethod, currency, accountStatus }.
 * hasPaymentMethod is true or false from Meta's answer, or null when Meta could not be asked.
 */
async function getWabaPaymentMethod(wabaId, token, { force = false } = {}) {
    const id = String(wabaId || '').trim();
    if (!id || !token) return { hasPaymentMethod: null, currency: null, accountStatus: null };

    const hit = cache.get(id);
    if (!force && hit && Date.now() - hit.at < TTL_MS) return hit.value;

    let value;
    try {
        const res = await axios.get(`${GRAPH_URL}/${id}`, {
            params: { fields: 'primary_funding_id,currency,status', access_token: token },
            timeout: 15000
        });
        const d = res.data || {};
        value = {
            hasPaymentMethod: !!d.primary_funding_id,
            currency: d.currency || null,
            accountStatus: d.status || null
        };
    } catch (err) {
        console.warn(`[WABA] Could not read payment method for ${id}:`, err.response?.data?.error?.message || err.message);
        // Don't cache a failure: the next call tries again.
        return { hasPaymentMethod: null, currency: null, accountStatus: null };
    }
    cache.set(id, { at: Date.now(), value });
    return value;
}

module.exports = { getWabaPaymentMethod };
