jest.mock('axios');
jest.mock('../models/User', () => ({ findAll: jest.fn(), findByPk: jest.fn() }));
jest.mock('../models/SystemNotification', () => ({ create: jest.fn() }));
jest.mock('../socket', () => ({ getIo: () => ({ to: () => ({ emit: jest.fn() }) }) }));
jest.mock('../services/whatsappAccounts', () => ({
    accountsOfWaba: jest.fn(),
    statusOf: jest.fn(async () => ({ metaPhoneNumberId: 'p1', metaNameStatus: 'PENDING', metaTier: 'TIER_1K' })),
    saveStatus: jest.fn(async () => true),
}));

const axios = require('axios');
const User = require('../models/User');
const { accountsOfWaba } = require('../services/whatsappAccounts');
const SystemNotification = require('../models/SystemNotification');
const { handleNameUpdate } = require('../services/waDisplayName');
const { registerPhone } = require('../utils/waRegistration');

const user = { id: 'u1', email: 'a@b.test', metaPhoneNumberId: 'p1', fbAccessToken: 't', metaDisplayPhoneNumber: '+91 98765 43210', save: jest.fn() };
const update = (decision, phone = '919876543210') => ({ decision, display_phone_number: phone, requested_verified_name: 'Shop' });

beforeEach(() => {
    jest.clearAllMocks();
    accountsOfWaba.mockResolvedValue([{ ownerId: 'u1', phoneNumberId: 'p1', accessToken: 't', displayPhoneNumber: '+91 98765 43210' }]);
    User.findByPk.mockResolvedValue({ ...user });
    axios.get.mockResolvedValue({ data: { id: 'p1', name_status: 'APPROVED' } });
    axios.post.mockResolvedValue({ data: { success: true } });
});

test('an approved name re-registers the matching number and tells the owner', async () => {
    await handleNameUpdate('waba1', update('APPROVED'));
    expect(axios.post.mock.calls[0][0]).toMatch(/\/p1\/register$/);
    expect(axios.post.mock.calls[0][1]).toEqual({ messaging_product: 'whatsapp', pin: '543210' });
    expect(SystemNotification.create.mock.calls[0][0]).toMatchObject({ type: 'Success', recipient: 'a@b.test' });
});

test('a failed re-register warns the owner to press the button', async () => {
    axios.post.mockRejectedValue({ response: { data: { error: { code: 133005, message: 'PIN mismatch' } } } });
    await handleNameUpdate('waba1', update('APPROVED'));
    const note = SystemNotification.create.mock.calls[0][0];
    expect(note.type).toBe('Warning');
    expect(note.message).toContain('Re-register number');
});

test('rejected, pending and other numbers never call register', async () => {
    await handleNameUpdate('waba1', update('REJECTED'));
    await handleNameUpdate('waba1', update('PENDING'));
    await handleNameUpdate('waba1', update('APPROVED', '15550000000'));
    expect(axios.post).not.toHaveBeenCalled();
    expect(SystemNotification.create).toHaveBeenCalledTimes(1);
});

test('a rate limit (80007) is reported as a failure, not as already registered', async () => {
    axios.post.mockRejectedValue({ response: { data: { error: { code: 80007, message: 'Rate limit' } } } });
    await expect(registerPhone({ phoneNumberId: 'p1', accessToken: 't' })).resolves.toMatchObject({ success: false, code: 80007 });
});

test('an approved name saves the refreshed status through the accounts service, keeping values Meta leaves out', async () => {
    const { saveStatus } = require('../services/whatsappAccounts');
    axios.get.mockResolvedValue({ data: { id: 'p1', name_status: 'APPROVED', display_phone_number: '+91 98765 43210' } });
    await handleNameUpdate('waba1', update('APPROVED'));
    expect(saveStatus).toHaveBeenCalledWith('u1', expect.objectContaining({ metaPhoneNumberId: 'p1', metaNameStatus: 'APPROVED', metaTier: 'TIER_1K' }));
});
