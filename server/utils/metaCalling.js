const axios = require('axios');
const { GRAPH_URL } = require('../config/metaGraph');

const GRAPH = `${GRAPH_URL}`;

// The number and token come from WhatsappAccounts (Phase 5a.3) by the owner on the Settings row the
// callers pass (they still use that row for the call options); the row's own fields are the fallback.
async function creds(settings) {
    const c = settings?.userId ? await require('../services/outbound/credentials').resolveSendSettings(settings.userId) : null;
    return c || settings;
}

const headers = (c) => ({
    Authorization: `Bearer ${c.metaAccessToken}`,
    'Content-Type': 'application/json',
});

/**
 * Enable/disable calling on the business number and apply our fixed policy:
 * customer-initiated only (no callback permission prompts), Meta voicemail off.
 * https://developers.facebook.com/docs/whatsapp/cloud-api/calling
 */
async function setCallingStatus(settings, enabled) {
    const body = {
        calling: {
            status: enabled ? 'ENABLED' : 'DISABLED',
            call_icon_visibility: 'DEFAULT',
            callback_permission_status: 'DISABLED',
            // Phase 1: we answer through the app (WebRTC), not a SIP trunk.
            sip: { status: 'DISABLED' },
        },
    };
    const c = await creds(settings);
    const { data } = await axios.post(`${GRAPH}/${c.metaPhoneNumberId}/settings`, body, {
        headers: headers(c),
        timeout: 15000,
    });
    return data;
}

/** Read the number's current calling settings (used to show real status in the app). */
async function getCallingSettings(settings) {
    const c = await creds(settings);
    const { data } = await axios.get(`${GRAPH}/${c.metaPhoneNumberId}/settings`, {
        headers: headers(c),
        params: { fields: 'calling' },
        timeout: 15000,
    });
    return data?.calling || null;
}

/** POST /<phone>/calls with an action: pre_accept | accept | reject | terminate. */
async function callAction(settings, { action, callId, sdp }) {
    const body = { messaging_product: 'whatsapp', call_id: callId, action };
    if (sdp) body.session = { sdp_type: 'answer', sdp };
    const c = await creds(settings);
    const { data } = await axios.post(`${GRAPH}/${c.metaPhoneNumberId}/calls`, body, {
        headers: headers(c),
        timeout: 15000,
    });
    return data;
}

const acceptCall = (settings, callId, sdp) => callAction(settings, { action: 'accept', callId, sdp });
const preAcceptCall = (settings, callId, sdp) => callAction(settings, { action: 'pre_accept', callId, sdp });
const rejectCall = (settings, callId) => callAction(settings, { action: 'reject', callId });
const terminateCall = (settings, callId) => callAction(settings, { action: 'terminate', callId });

module.exports = { setCallingStatus, getCallingSettings, callAction, acceptCall, preAcceptCall, rejectCall, terminateCall };
