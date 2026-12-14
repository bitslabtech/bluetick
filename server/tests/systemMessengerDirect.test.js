/**
 * Admin alerts without the database (services/systemMessenger sendAdminAlertDirect): uses the sender and
 * admin settings remembered while the database worked, sends through the gateway's no-ledger path, and
 * touches no model when sending.
 */
const mockSendWithoutLedger = jest.fn();
const mockConfig = { settings: {} };
jest.mock('../models/SystemConfig', () => ({ getCachedConfig: jest.fn(async () => mockConfig) }));
const mockSettingsFindOne = jest.fn();
jest.mock('../models/Settings', () => ({ findOne: (...a) => mockSettingsFindOne(...a) }));
// The admin's number and token come from WhatsappAccounts through the credentials helper (Phase 5a.2)
jest.mock('../services/outbound/credentials', () => ({ resolveSendSettings: (...a) => mockSettingsFindOne(...a) }));
jest.mock('../models/User', () => ({ findByPk: jest.fn() }));
jest.mock('../services/outbound', () => ({ sendMessage: jest.fn(), sendWithoutLedger: (...a) => mockSendWithoutLedger(...a) }));
jest.mock('../utils/inboxRecord', () => ({ buildTemplateData: jest.fn() }));

const SystemConfig = require('../models/SystemConfig');
const messenger = require('../services/systemMessenger');

const opts = { defaultEnabled: true };

beforeEach(() => {
    jest.clearAllMocks();
    mockSendWithoutLedger.mockResolvedValue({ ok: true, wamid: 'wamid.1' });
});

describe('planAdminAlert', () => {
    test('text mode: one text per admin number', () => {
        const plan = messenger.planAdminAlert({ adminNotificationNumbers: ['+91 98000 00001', '919800000002'] }, 'health_down', 'Database is DOWN', {}, opts);
        expect(plan).toEqual([
            { to: '919800000001', type: 'text', payload: { body: '🚨 *Admin Alert*\n\nDatabase is DOWN' } },
            { to: '919800000002', type: 'text', payload: { body: '🚨 *Admin Alert*\n\nDatabase is DOWN' } },
        ]);
    });

    test('template mode: variables in the declared order', () => {
        const plan = messenger.planAdminAlert({
            adminNotificationNumbers: ['919800000001'],
            adminNotificationEvents: { templateModeEnabled: true, health_down: { enabled: true, templateName: 'health_alert', languageCode: 'en_US' } },
        }, 'health_down', 'x', { check: 'Database', status: 'DOWN', detail: 'stuck' }, opts);
        expect(plan[0].payload).toEqual({
            templateName: 'health_alert', languageCode: 'en_US',
            components: [{ type: 'body', parameters: [{ type: 'text', text: 'Database' }, { type: 'text', text: 'DOWN' }, { type: 'text', text: 'stuck' }] }],
        });
    });

    test('switched off, or no admin numbers: nothing', () => {
        expect(messenger.planAdminAlert({ adminNotificationNumbers: ['1'], adminNotificationEvents: { health_down: { enabled: false } } }, 'health_down', 'x', {}, opts)).toEqual([]);
        expect(messenger.planAdminAlert({}, 'health_down', 'x', {}, opts)).toEqual([]);
    });
});

describe('sendAdminAlertDirect', () => {
    test('sends nothing before a sender has been remembered', async () => {
        expect(messenger.hasAlertRoute()).toBe(false);
        expect(await messenger.sendAdminAlertDirect('health_down', 'x', {}, opts)).toBe(false);
        expect(mockSendWithoutLedger).not.toHaveBeenCalled();
    });

    test('after a refresh, sends through the no-ledger path without reading the database again', async () => {
        mockConfig.settings = { linkedAdminUserId: 'admin-1', adminNotificationNumbers: ['919800000001'] };
        mockSettingsFindOne.mockResolvedValue({ metaPhoneNumberId: ' 1234567890 ', metaAccessToken: 'tok​-abc' });
        expect(await messenger.refreshAlertRoute()).toBe(true);
        expect(messenger.hasAlertRoute()).toBe(true);

        SystemConfig.getCachedConfig.mockClear();
        mockSettingsFindOne.mockClear();
        expect(await messenger.sendAdminAlertDirect('health_down', 'Health: Database is DOWN. stuck', {}, opts)).toBe(true);

        expect(SystemConfig.getCachedConfig).not.toHaveBeenCalled();
        expect(mockSettingsFindOne).not.toHaveBeenCalled();
        expect(mockSendWithoutLedger).toHaveBeenCalledWith({
            source: 'platform_alert',
            credentials: { token: 'tok-abc', phoneNumberId: '1234567890' },
            payload: {
                messaging_product: 'whatsapp', recipient_type: 'individual', to: '919800000001', type: 'text',
                text: { preview_url: true, body: '🚨 *Admin Alert*\n\nHealth: Database is DOWN. stuck' },
            },
        });
    });

    test('a Meta failure is reported as not sent, never thrown', async () => {
        mockSendWithoutLedger.mockResolvedValue({ ok: false, error: 'token expired' });
        const spy = jest.spyOn(console, 'error').mockImplementation(() => {});
        expect(await messenger.sendAdminAlertDirect('health_down', 'x', {}, opts)).toBe(false);
        expect(spy.mock.calls[0].join(' ')).toContain('token expired');
        spy.mockRestore();
    });
});
