/**
 * FlowBot "Notify Team" block (services/flowNotify.js), models stubbed:
 *   - only the flow owner's own team can get the alert; typed emails of other accounts are ignored
 *   - each chosen person gets a bell notification addressed to them, plus a push to just those people
 *   - an email goes out only when the account has its own Email SMTP set up
 */
const mockFindByPk = jest.fn();
const mockFindAll = jest.fn();
const mockNotifCreate = jest.fn();
const mockSettingsFindOne = jest.fn();
const mockPush = jest.fn(async () => {});
const mockSendMail = jest.fn(async () => ({}));
const mockEmit = jest.fn();

jest.mock('../models/User', () => ({ findByPk: (...a) => mockFindByPk(...a), findAll: (...a) => mockFindAll(...a) }));
jest.mock('../models/SystemNotification', () => ({ create: (...a) => mockNotifCreate(...a) }));
jest.mock('../models/Settings', () => ({ findOne: (...a) => mockSettingsFindOne(...a) }));
jest.mock('../utils/pushNotifications', () => ({ pushToWorkspace: (...a) => mockPush(...a) }));
jest.mock('../socket', () => ({ getIo: () => ({ to: () => ({ emit: mockEmit }) }) }));
jest.mock('nodemailer', () => ({ createTransport: () => ({ sendMail: (...a) => mockSendMail(...a) }) }));

const { notifyTeam, pickRecipients } = require('../services/flowNotify');

const owner = { id: 'owner-1', name: 'Priya', email: 'priya@shop.test' };
const anjali = { id: 'mem-1', name: 'Anjali', email: 'anjali@shop.test' };
const rahul = { id: 'mem-2', name: 'Rahul', email: 'rahul@shop.test' };
const team = [owner, anjali, rahul];

beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(console, 'log').mockImplementation(() => {});
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    mockFindByPk.mockResolvedValue({ id: 'owner-1', parentUserId: null });
    mockFindAll.mockResolvedValue(team);
    mockSettingsFindOne.mockResolvedValue(null);
});
afterEach(() => jest.restoreAllMocks());

describe('pickRecipients', () => {
    test('no choice means the whole team', () => {
        expect(pickRecipients(team, {})).toEqual(team);
        expect(pickRecipients(team, { recipient: 'All Users' })).toEqual(team);
    });
    test('chosen ids pick those members only', () => {
        expect(pickRecipients(team, { recipientIds: ['mem-2'] })).toEqual([rahul]);
    });
    test('ids of people outside the team are ignored', () => {
        expect(pickRecipients(team, { recipientIds: ['someone-else'] })).toEqual([]);
    });
    test('older blocks: typed emails count only when they belong to the team (any case, any separator)', () => {
        const data = { recipient: 'ANJALI@shop.test, victim@other-account.test; rahul@shop.test' };
        expect(pickRecipients(team, data)).toEqual([anjali, rahul]);
        expect(pickRecipients(team, { recipient: 'victim@other-account.test' })).toEqual([]);
    });
});

describe('notifyTeam', () => {
    test('a member running the flow resolves to the owner\'s team', async () => {
        mockFindByPk.mockResolvedValue({ id: 'mem-1', parentUserId: 'owner-1' });
        await notifyTeam('mem-1', {}, { subject: 'Hot lead', message: 'Call back' });
        const { Op } = require('sequelize');
        const or = mockFindAll.mock.calls[0][0].where[Op.or];
        expect(or).toEqual(expect.arrayContaining([{ id: 'owner-1' }, expect.objectContaining({ parentUserId: 'owner-1' })]));
    });

    test('saves one bell notification per chosen member, addressed to them, and pushes only to them', async () => {
        const r = await notifyTeam('owner-1', { recipientIds: ['mem-1'] }, { subject: 'Hot lead', message: 'Call back', conversationId: 'conv-9' });
        await r.extras;
        expect(r.sent).toBe(1);
        expect(mockNotifCreate).toHaveBeenCalledTimes(1);
        expect(mockNotifCreate).toHaveBeenCalledWith(expect.objectContaining({
            recipient: 'anjali@shop.test', title: 'Hot lead', message: 'Call back', status: 'Sent',
        }));
        expect(mockPush).toHaveBeenCalledWith('owner-1', expect.objectContaining({
            userIds: ['mem-1'], data: { type: 'flow_notify', conversationId: 'conv-9' },
        }));
    });

    test('never creates an "All Users" notification', async () => {
        await notifyTeam('owner-1', {}, { subject: 'S', message: 'M' });
        expect(mockNotifCreate).toHaveBeenCalledTimes(3);
        for (const [row] of mockNotifCreate.mock.calls) {
            expect(row.recipient).not.toBe('All Users');
            expect(row.recipient).toBeTruthy();
        }
    });

    test('a typed email of another account sends nothing', async () => {
        const r = await notifyTeam('owner-1', { recipient: 'victim@other-account.test' }, { subject: 'S', message: 'M' });
        await r.extras;
        expect(r.sent).toBe(0);
        expect(mockNotifCreate).not.toHaveBeenCalled();
        expect(mockPush).not.toHaveBeenCalled();
        expect(mockSendMail).not.toHaveBeenCalled();
    });

    test('no email without the account\'s own SMTP', async () => {
        const r = await notifyTeam('owner-1', {}, { subject: 'S', message: 'M' });
        await r.extras;
        expect(mockSendMail).not.toHaveBeenCalled();
    });

    test('emails the chosen members through the account\'s SMTP when it is set up', async () => {
        mockSettingsFindOne.mockResolvedValue({ smtpConfig: { host: 'smtp.shop.test', user: 'bot@shop.test', pass: 'x', fromName: 'Shop' } });
        const r = await notifyTeam('owner-1', { recipientIds: ['mem-1', 'mem-2'] }, { subject: 'Hot lead', message: '<b>Ravi</b> wants a call' });
        await r.extras;
        expect(mockSendMail).toHaveBeenCalledWith(expect.objectContaining({
            to: 'anjali@shop.test, rahul@shop.test', subject: 'Hot lead', text: '<b>Ravi</b> wants a call',
        }));
        expect(mockSendMail.mock.calls[0][0].html).toBeUndefined();
    });

    test('a failing mail server does not throw', async () => {
        mockSettingsFindOne.mockResolvedValue({ smtpConfig: { host: 'smtp.shop.test', user: 'bot@shop.test', pass: 'x' } });
        mockSendMail.mockRejectedValueOnce(new Error('timeout'));
        jest.spyOn(console, 'error').mockImplementation(() => {});
        const r = await notifyTeam('owner-1', {}, { subject: 'S', message: 'M' });
        await expect(r.extras).resolves.toBeDefined();
    });

    test('long subjects are cut to fit the title column', async () => {
        await notifyTeam('owner-1', { recipientIds: ['owner-1'] }, { subject: 'x'.repeat(400), message: 'M' });
        expect(mockNotifCreate.mock.calls[0][0].title.length).toBe(250);
    });
});
