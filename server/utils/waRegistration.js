/**
 * Registers a business phone number on the WhatsApp Cloud API. Used at signup, by the manual
 * re-register button, and after Meta approves a display name (the name applies only on register).
 * Meta allows 10 register calls per number in 72 hours, so nothing here retries by itself.
 */
const axios = require('axios');
const { GRAPH_URL } = require('../config/metaGraph');

const digits = (value) => String(value || '').replace(/\D/g, '');

/** The two-step PIN we set at signup: last 6 digits of the business phone number. */
function derivePin(displayPhone) {
    const d = digits(displayPhone);
    return d.length >= 6 ? d.slice(-6) : (process.env.WA_REGISTRATION_PIN || '000000');
}

const HINTS = {
    10: 'This number may already be registered under another WhatsApp account or provider. Release it there first in Meta Business Manager.',
    80007: 'Meta is rate limiting this WhatsApp account. Try again later.',
    131031: 'Meta has restricted this account or the two-step PIN is wrong. Check WhatsApp Manager.',
    133005: 'This number has a different two-step verification PIN. Turn off two-step verification in WhatsApp Manager, then try again.',
    133006: 'The phone number must be verified with Meta before it can be registered.',
    133008: 'Too many wrong PIN attempts. Try again later.',
    133009: 'The PIN was tried too quickly. Wait a few minutes and try again.',
    133016: 'Too many registration attempts for this number. Meta blocks it for 72 hours.'
};

/** Never throws: returns { success: true, data } or { success: false, code, error, hint }. */
async function registerPhone({ phoneNumberId, accessToken, displayPhone }) {
    try {
        const res = await axios.post(
            `${GRAPH_URL}/${phoneNumberId}/register`,
            { messaging_product: 'whatsapp', pin: derivePin(displayPhone) },
            { headers: { Authorization: `Bearer ${accessToken}` }, timeout: 20000 }
        );
        return { success: true, data: res.data };
    } catch (err) {
        const meta = err.response?.data?.error;
        return { success: false, code: meta?.code, error: meta?.message || err.message, hint: HINTS[meta?.code] || null };
    }
}

module.exports = { registerPhone, derivePin, digits };
