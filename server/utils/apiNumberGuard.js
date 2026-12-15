/**
 * WhatsApp API-to-API guard.
 *
 * Meta does not deliver messages from one WhatsApp Business API number to another, yet its
 * webhook still reports them as "delivered" — so the inbox showed grey double ticks for
 * messages the recipient never got. Meta gives no error we can rely on, so we detect it
 * ourselves: a recipient whose number is connected as a WhatsApp API number on this platform
 * (WhatsappAccounts.displayPhoneNumber, set on connect and removed on disconnect).
 *
 * Numbers registered on the API through other providers cannot be detected this way.
 */
const API_TO_API_ERROR = "This message cannot be sent because WhatsApp does not support messaging between API accounts.";

// The connected API numbers (digits only), kept in memory: there is one per connected account, so
// the set is small. Before 13 Dec 2026 every send ran a regexp_replace scan over all Users rows (plan
// 7.2 step 2). Reloaded every minute, and at once when an account changes in this process (the hooks in
// services/whatsappAccounts.js). Another API process can lag by up to a minute.
const TTL_MS = 60 * 1000;
let numbers = null; // Set of digit strings
let loadedAt = 0;
let loading = null;

function clearApiNumberCache() { numbers = null; loadedAt = 0; }

async function loadNumbers() {
    // The digits-only display number of every connected number (WhatsappAccounts.phoneDigits, kept in step
    // with the display number)
    const { sequelize } = require('../config/database');
    const rows = await sequelize.query(
        `SELECT "phoneDigits" AS d FROM "WhatsappAccounts" WHERE "phoneDigits" IS NOT NULL`,
        { type: sequelize.QueryTypes.SELECT });
    const set = new Set();
    for (const r of rows) if (r.d) set.add(String(r.d));
    return set;
}

async function connectedNumbers() {
    if (numbers && Date.now() - loadedAt < TTL_MS) return numbers;
    if (!loading) {
        loading = loadNumbers()
            .then((set) => { numbers = set; loadedAt = Date.now(); return set; })
            .finally(() => { loading = null; });
    }
    return loading;
}

/**
 * @param {string} phone  Recipient number in any format (+91 98765 43210, 919876543210, ...)
 * @returns {Promise<boolean>} true when the number is a connected WhatsApp API number
 */
async function isWhatsAppApiNumber(phone) {
    const digits = String(phone || '').replace(/\D/g, '');
    if (digits.length < 8) return false;
    try {
        return (await connectedNumbers()).has(digits);
    } catch (err) {
        // Never block a send because the check itself failed
        console.error('[API-TO-API GUARD] Lookup failed, allowing send:', err.message);
        return false;
    }
}

module.exports = { isWhatsAppApiNumber, API_TO_API_ERROR, clearApiNumberCache };
