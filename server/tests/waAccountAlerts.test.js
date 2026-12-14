jest.mock('../models/User', () => ({ findByPk: jest.fn(), __user: null }));
jest.mock('../models/SystemNotification', () => ({ create: jest.fn() }));
jest.mock('../socket', () => ({ getIo: () => ({ to: () => ({ emit: jest.fn() }) }) }));
// The accounts service reads and writes the fake user below
jest.mock('../services/whatsappAccounts', () => ({
    statusOf: jest.fn(async (id, u) => u),
    saveStatus: jest.fn(async (id, patch) => { Object.assign(require('../models/User').__user, patch); return true; }),
}));

const User = require('../models/User');
const SystemNotification = require('../models/SystemNotification');
const { handleAccountAlert, clearResolvedAlert } = require('../services/waAccountAlerts');

const alertValue = (alert_type, extra = {}) => ({
    entity_type: 'BUSINESS', entity_id: 'b1',
    alert_info: { alert_type, alert_severity: 'WARNING', alert_status: 'ACTIVE', alert_description: 'Meta says why.', ...extra }
});
let user;

beforeEach(() => {
    jest.clearAllMocks();
    user = { id: 'u1', email: 'a@b.test', metaTier: 'TIER_250', metaAccountAlert: null, save: jest.fn() };
    User.__user = user;
    User.findByPk.mockResolvedValue(user);
});

test('a deferred limit increase is kept for Settings and sent to the bell', async () => {
    await handleAccountAlert('u1', alertValue('INCREASED_CAPABILITIES_ELIGIBILITY_DEFERRED'));
    expect(user.metaAccountAlert).toMatchObject({ type: 'INCREASED_CAPABILITIES_ELIGIBILITY_DEFERRED', tier: 'TIER_250', description: 'Meta says why.' });
    expect(SystemNotification.create.mock.calls[0][0]).toMatchObject({ type: 'Warning', recipient: 'a@b.test' });
});

test('green tick approved notifies and clears an earlier rejection', async () => {
    user.metaAccountAlert = { type: 'OBA_REJECTED' };
    await handleAccountAlert('u1', alertValue('OBA_APPROVED', { alert_severity: 'INFORMATIONAL' }));
    expect(user.metaAccountAlert).toBeNull();
    expect(SystemNotification.create.mock.calls[0][0].type).toBe('Success');
});

test('Meta closing the alert (status NONE) clears it without a notification', async () => {
    user.metaAccountAlert = { type: 'PROFILE_PICTURE_LOST' };
    await handleAccountAlert('u1', alertValue('PROFILE_PICTURE_LOST', { alert_status: 'NONE' }));
    expect(user.metaAccountAlert).toBeNull();
    expect(SystemNotification.create).not.toHaveBeenCalled();
});

test('a limit alert clears once the limit goes up, not before', () => {
    user.metaAccountAlert = { type: 'INCREASED_CAPABILITIES_ELIGIBILITY_DEFERRED', tier: 'TIER_250' };
    expect(clearResolvedAlert(user)).toBe(false);
    user.metaTier = 'TIER_2K';
    expect(clearResolvedAlert(user)).toBe(true);
    expect(user.metaAccountAlert).toBeNull();
});
