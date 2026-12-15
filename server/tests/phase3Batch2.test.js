// Phase 3 batch 2: the API-number send guard reads a small in-memory set (plan 7.2 step 2), the webhook
// loads settings, user and campaign logs once per event (7.2 step 4), and the campaign sender keeps the
// log it created instead of reading it back (2.4).
const fs = require('fs');
const path = require('path');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

describe('API-number guard', () => {
    let User, sequelize, hooks, guard;
    beforeEach(() => {
        jest.resetModules();
        hooks = {};
        jest.doMock('../models/User', () => ({
            addHook: jest.fn((type, name, fn) => { hooks[type] = fn; }),
        }));
        // The numbers come from WhatsappAccounts.phoneDigits (Phase 5a.3), digits only
        jest.doMock('../config/database', () => ({
            sequelize: { query: jest.fn(async () => [{ d: '919876543210' }, { d: '15550100000' }]), QueryTypes: { SELECT: 'SELECT' } },
        }));
        User = require('../models/User');
        sequelize = require('../config/database').sequelize;
        guard = require('../utils/apiNumberGuard');
    });

    test('matches connected numbers in any format, with one load for many checks', async () => {
        expect(await guard.isWhatsAppApiNumber('919876543210')).toBe(true);
        expect(await guard.isWhatsAppApiNumber('+1 555 010 0000')).toBe(true);
        expect(await guard.isWhatsAppApiNumber('919876543211')).toBe(false);
        expect(await guard.isWhatsAppApiNumber('12345')).toBe(false); // too short: not checked
        expect(sequelize.query).toHaveBeenCalledTimes(1);
        expect(sequelize.query.mock.calls[0][0]).toMatch(/phoneDigits/);
    });

    test('parallel first checks share one load', async () => {
        await Promise.all([guard.isWhatsAppApiNumber('919876543210'), guard.isWhatsAppApiNumber('919876543211')]);
        expect(sequelize.query).toHaveBeenCalledTimes(1);
    });

    test('a user change (connect / disconnect) reloads it', async () => {
        await guard.isWhatsAppApiNumber('919876543210');
        hooks.afterSave({ id: 'u1' });
        sequelize.query.mockResolvedValueOnce([]);
        expect(await guard.isWhatsAppApiNumber('919876543210')).toBe(false);
        expect(sequelize.query).toHaveBeenCalledTimes(2);
    });

    test('a failed load never blocks a send, and is retried next time', async () => {
        jest.spyOn(console, 'error').mockImplementation(() => {});
        sequelize.query.mockRejectedValueOnce(new Error('db down'));
        expect(await guard.isWhatsAppApiNumber('919876543210')).toBe(false);
        expect(await guard.isWhatsAppApiNumber('919876543210')).toBe(true);
        console.error.mockRestore();
    });
});

describe('webhook: one lookup per event', () => {
    const src = read('routes/webhook.js');
    test('settings and user are read once and shared', () => {
        expect(src.match(/Settings\.findOne\(\{ where: \{ userId \} \}\)/g)).toHaveLength(1);
        expect(src.match(/User\.findByPk\(/g)).toHaveLength(1);
        expect(src.match(/await getEventSettings\(\)/g).length).toBe(5);
    });
    test('campaign messages go through the per-event map, from the ledger (Phase 5e.2b/5e.3)', () => {
        expect(src).not.toMatch(/MessageLog\./);
        expect(src.match(/findCampaignMessage\(/g).length).toBe(4); // inbox card, 131049, button click, opt-out count
    });
    test('the inbound limit check uses the sender\'s cached limit', () => {
        expect(src).toMatch(/require\('\.\.\/services\/outbound\/allowance'\)\.getMessageLimit\(userId\)/);
        expect(src).not.toMatch(/getUserPlanLimits\(/);
    });
});

test('campaign sender writes the inbox card and Meta time on the ledger row it was given', () => {
    const src = read('utils/campaignProcessor.js');
    expect(src).not.toMatch(/models\/MessageLog|MessageLog\./);
    expect(src).toMatch(/mirror\(\s*\{ outboundId: sent\.outboundId, wamid: sentMessageId \}, \{ inboxPayload \}\)/);
});
