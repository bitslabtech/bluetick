// Phase 5e.2a: campaign recipients come from the outbound ledger, in the old MessageLog shape
const fs = require('fs');
const path = require('path');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const { toRecipient, HIDDEN_FROM_LIST } = require('../services/outbound/recipients');

describe('toRecipient', () => {
    const row = {
        id: 'i1', wamid: 'wamid.1', status: 'delivered', toPhone: '919800000001', contactId: 'c1', campaignId: 'k1',
        errorReason: null, errorCode: null, metaTimestamp: '1790000000', clickedButton: null, retryCount: 0, retryAfter: null,
        createdAt: 'c', updatedAt: 'u',
    };
    test('gives the fields the web app reads, status in upper case', () => {
        expect(toRecipient(row)).toEqual({
            id: 'i1', messageId: 'wamid.1', status: 'DELIVERED', phone: '919800000001', contactId: 'c1', campaignId: 'k1',
            error: null, metaTimestamp: '1790000000', clickedButton: null, clickedButtons: [], retryCount: 0, retryAfter: null, errorCode: null,
            createdAt: 'c', updatedAt: 'u',
        });
    });
    test('failure reason, numeric error code, retry fields and button', () => {
        const r = toRecipient({ ...row, status: 'retry_pending', errorCode: '131049', errorReason: 'Meta frequency cap', retryCount: 2, retryAfter: 'later', clickedButton: 'Yes' });
        expect(r).toMatchObject({ status: 'RETRY_PENDING', errorCode: 131049, error: 'Meta frequency cap', retryCount: 2, retryAfter: 'later', clickedButton: 'Yes' });
    });
    test('every press is listed in order; a row from before the history column has just the latest', () => {
        const many = toRecipient({ ...row, status: 'clicked', clickedButton: 'Kerala', clicks: [{ b: 'Delhi', at: 't1' }, { b: 'Goa', at: 't2' }, { b: 'Kerala', at: 't3' }] });
        expect(many.clickedButtons).toEqual([{ button: 'Delhi', at: 't1' }, { button: 'Goa', at: 't2' }, { button: 'Kerala', at: 't3' }]);
        expect(many.clickedButton).toBe('Kerala');
        const old = toRecipient({ ...row, status: 'clicked', clickedButton: 'Yes', clickedAt: 'ct' });
        expect(old.clickedButtons).toEqual([{ button: 'Yes', at: 'ct' }]);
    });
    test('a non-numeric error code (e.g. NETWORK) becomes null; a queued row is PENDING', () => {
        expect(toRecipient({ ...row, errorCode: 'NETWORK' }).errorCode).toBeNull();
        expect(toRecipient({ ...row, status: 'queued' }).status).toBe('PENDING');
    });
    test('superseded and in-flight rows are left out of lists', () => {
        expect(HIDDEN_FROM_LIST).toEqual(['retried', 'queued']);
    });
});

describe('who reads the ledger', () => {
    test('messages.js, billing.js, quotaUsage.js and the resume list no longer read MessageLogs', () => {
        const m = read('routes/messages.js');
        expect(m).toMatch(/recipients'\)\.forRetarget\(/);
        expect(m).toMatch(/recipients'\)\.listPage\(/);
        expect(m).not.toMatch(/MessageLog\.(findAll|findAndCountAll)/);
        expect(read('routes/billing.js')).not.toMatch(/MessageLog/);
        expect(read('utils/quotaUsage.js')).not.toMatch(/MessageLog/);
        expect(read('utils/campaignProcessor.js')).toMatch(/recipients'\)\.sentPhones\(campaignId\)/);
    });
    test('the web app drops a RETRIED row from the live feed', () => {
        expect(fs.readFileSync(path.join(__dirname, '..', '..', 'client/src/pages/CampaignDetails.jsx'), 'utf8')).toMatch(/=== 'RETRIED'\) logsById\.delete/);
    });
});

describe('5e.2b: the retry queue and the webhook read the ledger', () => {
    test('the retry queue is the ledger rows waiting for a retry', () => {
        const src = read('utils/retryProcessor.js');
        expect(src).toMatch(/OutboundMessage\.unscoped\(\)\.findAll\(\{\s*where: \{\s*status: 'retry_pending',\s*retryAfter: \{ \[Op\.lte\]: now \}/);
        expect(src).not.toMatch(/MessageLog\.findAll/);
        // a retry that cannot be sent at all leaves the queue
        expect(src).toMatch(/await failRetry\(log, 'Parent campaign not found during retry\.'\)/);
        expect(src).toMatch(/await failRetry\(log, 'Template not found during retry\.'\)/);
    });
    test('the webhook takes the inbox card, the phone and the retry count from the ledger row', () => {
        const src = read('routes/webhook.js');
        expect(src).toMatch(/const logPhone = log\.toPhone;/);
        expect(src).toMatch(/const log131049 = await findCampaignMessage\(metaMessageId\);/);
        expect(src).toMatch(/unscoped\(\)\.findOne\(\{\s*where: \{ wamid \}/);
    });
});

describe('the pressed button reaches the campaign page', () => {
    test('the press is saved (appended to the history) before the status changes and the page is told', () => {
        const st = read('services/outbound/status.js');
        const press = st.indexOf("recipientExtras').addClick(");
        expect(press).toBeGreaterThan(0);
        expect(press).toBeLessThan(st.indexOf('status: next,'));
        expect(read('routes/webhook.js')).toMatch(/isClick: [^\n]+\n\s+clickedButton: messageBody,/);
    });
    test('the history is one atomic statement on campaign messages only, capped', () => {
        const src = read('services/outbound/recipientExtras.js');
        expect(src).toMatch(/COALESCE\("clicks", '\[\]'::jsonb\) \|\| CAST\(:entry AS jsonb\)/);
        expect(src).toMatch(/"campaignId" IS NOT NULL/);
        expect(src).toMatch(/MAX_CLICKS = 100/);
    });
});
