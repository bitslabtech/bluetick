/**
 * The gateway's emergency path for platform admin alerts (services/outbound sendWithoutLedger): no database,
 * marked as a gateway send for the runtime guard, refuses every other source, never throws.
 */
const mockPost = jest.fn();
jest.mock('axios', () => ({ post: (...a) => mockPost(...a) }));
const mockCreate = jest.fn();
jest.mock('../models/OutboundMessage', () => ({ create: (...a) => mockCreate(...a) }));
jest.mock('../services/outbound/credentials', () => ({ resolveCredentials: jest.fn(), resolvePlatformAccount: jest.fn() }));
jest.mock('../services/outbound/allowance', () => ({ reserve: jest.fn(), release: jest.fn() }));
jest.mock('../services/outbound/time', () => ({ getAccountTimezone: jest.fn(), periodKey: jest.fn() }));
jest.mock('../services/outbound/status', () => ({ flushPending: jest.fn() }));

const { sendWithoutLedger } = require('../services/outbound');

const credentials = { token: 'tok', phoneNumberId: '123' };
const payload = { recipient_type: 'individual', to: '919800000001', type: 'text', text: { body: 'hi' } };

beforeEach(() => jest.clearAllMocks());

test('sends a platform admin alert without touching the database', async () => {
    mockPost.mockResolvedValue({ status: 200, data: { messages: [{ id: 'wamid.9' }] } });
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    expect(await sendWithoutLedger({ source: 'platform_alert', credentials, payload })).toMatchObject({ ok: true, wamid: 'wamid.9' });
    const [url, body, config] = mockPost.mock.calls[0];
    expect(url).toMatch(/\/123\/messages$/);
    expect(body).toEqual({ messaging_product: 'whatsapp', ...payload });
    expect(config).toMatchObject({ btGateway: true, timeout: 10000, headers: { Authorization: 'Bearer tok' } });
    expect(mockCreate).not.toHaveBeenCalled();
    expect(warn.mock.calls[0][0]).toContain('without a ledger row');
    warn.mockRestore();
});

test('refuses any other source, so features cannot skip the ledger', async () => {
    for (const source of ['campaign', 'platform_message', 'inbox_reply', undefined]) {
        expect(await sendWithoutLedger({ source, credentials, payload })).toMatchObject({ ok: false, errorCode: 'LOCAL' });
    }
    expect(mockPost).not.toHaveBeenCalled();
});

test('Meta errors and network errors come back as not sent, never thrown', async () => {
    mockPost.mockResolvedValueOnce({ status: 401, data: { error: { code: 190, message: 'token expired' } } });
    expect(await sendWithoutLedger({ source: 'platform_alert', credentials, payload })).toEqual({ ok: false, error: 'token expired', errorCode: '190' });
    mockPost.mockRejectedValueOnce(new Error('ETIMEDOUT'));
    expect(await sendWithoutLedger({ source: 'platform_alert', credentials, payload })).toEqual({ ok: false, error: 'ETIMEDOUT', errorCode: 'NETWORK' });
    expect(await sendWithoutLedger({ source: 'platform_alert', credentials: {}, payload })).toMatchObject({ ok: false, errorCode: 'LOCAL' });
});
