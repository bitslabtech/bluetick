/**
 * A contact's "Not on WhatsApp" / "Opted Out" mark against broadcasts and their automatic retries.
 * Meta can accept a broadcast message and report "not on WhatsApp" seconds later, or the customer can opt out,
 * while the batch is still sending. Marking accepted contacts 'Active' afterwards must not undo either mark,
 * and a retry due hours later must not go to a contact marked in the meantime.
 * Runs the real campaign and retry processors with the database and Meta stubbed.
 */
const mockContacts = new Map();
const mockMatches = (row, where) => (where[require('sequelize').Op.or] || [{}]).some((w) => mockFields(row, w)) && mockFields(row, where);
const mockFields = (row, where) => Object.entries(where).every(([k, v]) => {
    if (Array.isArray(v)) return v.includes(row[k]);
    if (v && typeof v === 'object') {
        const { Op } = require('sequelize');
        if (v[Op.in]) return v[Op.in].includes(row[k]);
        if (v[Op.notIn]) return !v[Op.notIn].includes(row[k]);
        if (v[Op.ne] !== undefined) return row[k] !== v[Op.ne];
        throw new Error(`operator on ${k} not handled by this stub`);
    }
    return row[k] === v;
});
const mockSend = jest.fn();
const mockDueRows = jest.fn();
const mockLedgerUpdate = jest.fn(async () => [1]);
const mockCampaign = { id: 'camp-1', userId: 'u1', templateId: 't1', targetConfig: {}, update: jest.fn() };

jest.mock('p-limit', () => () => (fn) => fn());
jest.mock('../models/Contact', () => ({
    findAll: async ({ where }) => [...mockContacts.values()].filter((c) => mockMatches(c, where)).map((c) => ({ ...c })),
    findByPk: async (id) => ({ ...mockContacts.get(id) }),
    findOne: async ({ where }) => [...mockContacts.values()].find((c) => mockMatches(c, where)) || null,
    update: async (patch, { where }) => {
        const hit = [...mockContacts.values()].filter((c) => mockMatches(c, where));
        hit.forEach((c) => Object.assign(c, patch));
        return [hit.length];
    },
}));
jest.mock('../models/Message', () => ({ findByPk: async () => mockCampaign }));
jest.mock('../models/Template', () => ({ findByPk: async () => ({ id: 't1', name: 'offer', content: 'Hello', language: 'en' }) }));
jest.mock('../models/Settings', () => ({}));
jest.mock('../models/OutboundMessage', () => ({ unscoped: () => ({ findAll: (...a) => mockDueRows(...a) }), update: (...a) => mockLedgerUpdate(...a) }));
jest.mock('../models/Conversation', () => ({}));
jest.mock('../models/ChatMessage', () => ({}));
jest.mock('../utils/findOrCreateRow', () => ({ findOrCreateRow: async () => { throw new Error('inbox not under test'); } }));
jest.mock('../socket', () => ({ getIo: () => ({ to: () => ({ emit: () => {} }) }), emitNewMessageToTeam: () => {} }));
jest.mock('../services/outbound', () => ({ sendMessage: (...a) => mockSend(...a), recordLocalFailure: jest.fn(), markRetried: async () => {} }));
jest.mock('../services/outbound/credentials', () => ({ resolveSendSettings: async () => ({ metaPhoneNumberId: 'pn', metaAccessToken: 'test' }) }));
jest.mock('../services/outbound/recipientExtras', () => ({ mirror: async () => {} }));
jest.mock('../services/outbound/campaignLive', () => ({ notifyCampaign: () => {} }));
jest.mock('../utils/planLimits', () => ({
    getUserPlanLimits: async () => ({ messageLimit: -1 }), getMonthlyMessageCount: async () => 0, checkLimit: () => ({ allowed: true }),
}));

const statuses = () => Object.fromEntries([...mockContacts.values()].map((c) => [c.id, c.status]));
const phoneOf = (id) => `91987654321${id}`;
const add = (id, status) => mockContacts.set(id, { id, userId: 'u1', name: id, phone: phoneOf(id), email: '', tags: [], status });

beforeEach(() => {
    jest.clearAllMocks();
    mockContacts.clear();
    for (const m of ['log', 'warn', 'error']) jest.spyOn(console, m).mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

// Meta accepts every message; the later report / opt-out arrives before the send returns
const acceptThenMark = (marks) => mockSend.mockImplementation(async ({ refs }) => {
    if (marks[refs.contactId]) mockContacts.get(refs.contactId).status = marks[refs.contactId];
    return { ok: true, wamid: `wamid.${refs.contactId}`, outboundId: 'o1', data: {} };
});

test('broadcast: marks set while the batch is sending are kept, and the next broadcast leaves them out', async () => {
    ['1', '2', '3'].forEach((id) => add(id, 'New'));
    add('4', 'Active');
    mockCampaign.targetConfig = { contactIds: ['1', '2', '3', '4'] };
    acceptThenMark({ 2: 'Not on WhatsApp', 3: 'Opted Out' });
    const processCampaign = require('../utils/campaignProcessor');

    await processCampaign('camp-1');
    expect(mockSend).toHaveBeenCalledTimes(4);
    expect(statuses()).toEqual({ 1: 'Active', 2: 'Not on WhatsApp', 3: 'Opted Out', 4: 'Active' });

    mockSend.mockClear();
    await processCampaign('camp-1');
    expect(mockSend.mock.calls.map(([a]) => a.refs.contactId).sort()).toEqual(['1', '4']);
});

const dueRow = (id, contactId = id) => ({
    id: `row-${id}`, ownerId: 'u1', campaignId: 'camp-1', toPhone: phoneOf(id), contactId, retryCount: 1, wamid: `old.${id}`,
});

test('retry: a successful retry marks a new contact Active but keeps the other marks', async () => {
    ['1', '2', '3'].forEach((id) => add(id, 'New'));
    mockDueRows.mockResolvedValue(['1', '2', '3'].map((id) => dueRow(id)));
    acceptThenMark({ 2: 'Not on WhatsApp', 3: 'Opted Out' });
    const { processRetries } = require('../utils/retryProcessor');

    await processRetries();
    expect(mockSend).toHaveBeenCalledTimes(3);
    expect(statuses()).toEqual({ 1: 'Active', 2: 'Not on WhatsApp', 3: 'Opted Out' });
});

test('retry: not sent to a contact who opted out or is not on WhatsApp since the first try', async () => {
    add('1', 'Active');
    add('2', 'Opted Out');
    add('3', 'Not on WhatsApp');
    add('4', 'Opted Out'); // its number was typed into the campaign: the row has no contactId
    add('5', 'Opted Out');
    mockContacts.get('5').userId = 'other-account'; // same number, opted out of another business only
    mockDueRows.mockResolvedValue([dueRow('1'), dueRow('2'), dueRow('3'), dueRow('4', null), dueRow('5', null)]);
    acceptThenMark({});
    const { processRetries } = require('../utils/retryProcessor');

    await processRetries();
    expect(mockSend.mock.calls.map(([a]) => a.payload.to).sort()).toEqual([phoneOf('1'), phoneOf('5')]);
    const cancelled = Object.fromEntries(mockLedgerUpdate.mock.calls.map(([patch, { where }]) => [where.id, patch]));
    expect(cancelled).toEqual({
        'row-2': expect.objectContaining({ status: 'failed', retryAfter: null, errorReason: 'Retry cancelled: contact opted out' }),
        'row-3': expect.objectContaining({ status: 'failed', retryAfter: null, errorReason: 'Retry cancelled: number is not on WhatsApp' }),
        'row-4': expect.objectContaining({ status: 'failed', retryAfter: null, errorReason: 'Retry cancelled: contact opted out' }),
    });
});
