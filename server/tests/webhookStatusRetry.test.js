/**
 * Delivery-status updates from Meta (plan bug 5.20): if one can't be saved, the event fails after the rest
 * of it has run, so the durable webhook inbox retries it. Before, the error was only logged and the event
 * was marked done, so the status was lost. Runs the real processor with the database stubbed.
 */
const mockChatFind = jest.fn();
const mockApplyStatus = jest.fn();
const mockMarkRetryPending = jest.fn();
const mockLedgerFind = jest.fn();

jest.mock('../models/Settings', () => ({ findOne: async () => ({ userId: 'u1' }) }));
jest.mock('../models/User', () => ({ findByPk: async (id) => ({ id }) }));
jest.mock('../services/whatsappAccounts', () => ({ ownerOfNumber: async () => null, reportMissingRow: () => {} })); // number lookup falls back to Settings (Phase 5a.2)
jest.mock('../models/OutboundMessage', () => ({ unscoped: () => ({ findOne: (...a) => mockLedgerFind(...a) }) }));
jest.mock('../models/ChatMessage', () => ({ findOne: (...a) => mockChatFind(...a) }));
jest.mock('../services/outbound/status', () => ({ applyStatus: (...a) => mockApplyStatus(...a), canMove: () => true, markRetryPending: (...a) => mockMarkRetryPending(...a) }));
jest.mock('../socket', () => ({ getIo: () => ({ to: () => ({ emit: () => {} }) }), emitNewMessageToTeam: () => {} }));
for (const m of ['../models/Conversation', '../models/Template', '../models/SystemNotification', '../models/UserAddon', '../models/Addon',
    '../models/Contact', '../models/Flow', '../models/ContactFlowState']) {
    jest.mock(m, () => ({}));
}
jest.mock('../services/FlowRunner', () => function FlowRunner() {});
jest.mock('../services/outbound', () => ({}));
jest.mock('../services/webhookInbox', () => ({ recordInboundEvent: jest.fn(), runEvent: jest.fn() }));
jest.mock('../utils/storageProvider', () => ({ processAndStoreBuffer: jest.fn() }));
jest.mock('../utils/pushNotifications', () => ({ pushToWorkspace: jest.fn(), senderLabel: jest.fn() }));
jest.mock('../services/waDisplayName', () => ({ handleNameUpdate: jest.fn() }));
jest.mock('../services/waAccountAlerts', () => ({ handleAccountAlert: jest.fn() }));
jest.mock('../services/AutoTagger', () => ({ applyAutoTags: jest.fn() }));
jest.mock('../utils/planLimits', () => ({ getMonthlyMessageCount: jest.fn(), getUserPlanLimits: jest.fn() }));
jest.mock('../routes/ctwa', () => ({ fireCapiEvent: jest.fn() }));

const { processWhatsAppWebhook } = require('../routes/webhook');

const statusEvent = (status = 'delivered') => ({
    object: 'whatsapp_business_account',
    entry: [{ id: 'waba-1', changes: [{ field: 'messages', value: { metadata: { phone_number_id: 'pn-1' }, statuses: [{ id: 'wamid.1', status }] } }] }],
});

let errorLog;
beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(console, 'log').mockImplementation(() => {});
    errorLog = jest.spyOn(console, 'error').mockImplementation(() => {});
    mockApplyStatus.mockResolvedValue();
    mockChatFind.mockResolvedValue(null);
    mockLedgerFind.mockResolvedValue(null);
});
afterEach(() => jest.restoreAllMocks());

test('a status that saves normally finishes the event', async () => {
    // the inbox copy already exists and is updated; the ledger update ran
    const save = jest.fn();
    mockChatFind.mockResolvedValueOnce({ id: 'cm-1', status: 'sent', conversationId: 'c1', save });
    await expect(processWhatsAppWebhook(statusEvent(), 'u1')).resolves.toBeUndefined();
    expect(mockApplyStatus).toHaveBeenCalled();
    expect(save).toHaveBeenCalled();
});

test('a database error while saving a status fails the event so it is retried, after the rest has run', async () => {
    mockLedgerFind.mockRejectedValue(new Error('connection terminated'));
    // the inbox copy of a first delivery reads the campaign message's ledger row and fails
    await expect(processWhatsAppWebhook(statusEvent(), 'u1')).rejects.toThrow(
        /1 delivery status update\(s\) not saved; the event will be retried: inbox copy: connection terminated/);
    expect(mockApplyStatus).toHaveBeenCalled(); // the ledger update still ran
    expect(mockChatFind).toHaveBeenCalled();    // so did the inbox update
});

test('a ledger failure is retried too', async () => {
    mockApplyStatus.mockRejectedValue(new Error('deadlock detected'));
    await expect(processWhatsAppWebhook(statusEvent('read'), 'u1')).rejects.toThrow(/ledger: deadlock detected/);
});

test('5.6 and 5.8 in the inbound path: top-ups counted once, new contacts detected by the create result', () => {
    const src = require('fs').readFileSync(require('path').join(__dirname, '..', 'routes', 'webhook.js'), 'utf8');
    expect(src).not.toMatch(/limits\.messageLimit \+ \(user\?\.extraTopupMessages/);
    expect(src).not.toMatch(/if \(contact\.isNewRecord\)/);
    expect(src).toMatch(/if \(contactCreated\) \{/);
});

test('a failed 131049 status reads the campaign message once and schedules the retry on the ledger row', async () => {
    mockLedgerFind.mockResolvedValue({ id: 'ob-1', campaignId: 'camp-1', retryCount: 0 });
    const ev = statusEvent('failed');
    ev.entry[0].changes[0].value.statuses[0].errors = [{ code: 131049, title: 'frequency cap' }];
    await processWhatsAppWebhook(ev, 'u1');
    expect(mockLedgerFind).toHaveBeenCalledTimes(1);
    expect(mockMarkRetryPending).toHaveBeenCalledWith('wamid.1');
});
