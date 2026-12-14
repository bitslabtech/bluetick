/**
 * Reads a business phone number's status from Meta: messaging limit, display name review, quality.
 */
const axios = require('axios');
const { GRAPH_URL } = require('../config/metaGraph');

const BASE_FIELDS = 'id,display_phone_number,quality_rating,verified_name,name_status,code_verification_status,messaging_limit_tier';
// The current messaging limit field. messaging_limit_tier (above) is deprecated and only a fallback.
const LIMIT_FIELD = 'whatsapp_business_manager_messaging_limit';

async function fetchPhoneDetails(phoneNumberId, accessToken) {
    const get = async (fields) => (await axios.get(`${GRAPH_URL}/${phoneNumberId}`, {
        params: { fields, access_token: accessToken }, timeout: 20000
    })).data;
    try {
        return await get(`${BASE_FIELDS},${LIMIT_FIELD}`);
    } catch (err) {
        // 100 = Meta rejected a parameter. Don't lose the whole status over the limit field.
        if (err.response?.data?.error?.code !== 100) throw err;
        console.warn('[WA STATUS] Meta rejected the messaging limit field, using legacy tier:', err.response.data.error.message);
        return get(BASE_FIELDS);
    }
}

/** The number already connected if the WhatsApp account still has it, otherwise its first number. */
async function findPhoneNumberId(wabaId, accessToken, connectedId) {
    const res = await axios.get(`${GRAPH_URL}/${wabaId}/phone_numbers`, {
        params: { fields: 'id', limit: 100, access_token: accessToken }, timeout: 20000
    });
    const ids = (res.data?.data || []).map(p => p.id);
    return ids.includes(connectedId) ? connectedId : (ids[0] || null);
}

/**
 * The status fields Meta's answer sets, given the number's current status (metaPhoneNumberId, metaNameStatus,
 * metaTier; services/whatsappAccounts statusOf). A value Meta leaves out is kept only for the same number.
 * Saved with saveStatus() in services/whatsappAccounts.
 */
function phoneDetailsPatch(current, data) {
    const cur = current || {};
    const sameNumber = cur.metaPhoneNumberId === data.id;
    const kept = (value) => (sameNumber ? value : null);
    return {
        metaPhoneNumberId: data.id,
        metaDisplayPhoneNumber: data.display_phone_number,
        metaQualityRating: data.quality_rating,
        metaVerifiedName: data.verified_name,
        metaNameStatus: data.name_status || kept(cur.metaNameStatus),
        metaTier: data[LIMIT_FIELD] || data.messaging_limit_tier || kept(cur.metaTier) || 'UNKNOWN',
    };
}

/** Copies Meta's answer onto a User row (the Facebook sign-up flow, which still saves the row itself). */
function applyPhoneDetails(user, data) {
    Object.assign(user, phoneDetailsPatch(user, data));
}

module.exports = { fetchPhoneDetails, findPhoneNumberId, applyPhoneDetails, phoneDetailsPatch };
