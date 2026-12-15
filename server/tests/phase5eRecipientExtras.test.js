/**
 * Database plan, Phase 5e.1: the fields a campaign recipient keeps in MessageLogs are also written on the
 * OutboundMessages ledger row (migration 0009), by the same code that writes them on the MessageLog.
 * (Migration, backfill and the check script were also run on a real Postgres.)
 */
const fs = require('fs');
const path = require('path');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

const mockUpdate = jest.fn();
jest.mock('../models/OutboundMessage', () => ({ update: (...a) => mockUpdate(...a) }));
jest.mock('../config/database', () => ({ sequelize: {} }));

const { mirror, FIELDS } = require('../services/outbound/recipientExtras');

beforeEach(() => { mockUpdate.mockReset(); mockUpdate.mockResolvedValue([1]); });

test('writes only the recipient fields, by ledger id, without bumping updatedAt', async () => {
    const n = await mirror({ outboundId: 'o1', wamid: 'w1' }, { retryCount: 2, status: 'sent', inboxPayload: '{}', other: 1 });
    expect(n).toBe(1);
    expect(mockUpdate).toHaveBeenCalledWith({ retryCount: 2, inboxPayload: '{}' }, expect.objectContaining({ where: { id: 'o1' }, silent: true, paranoid: false }));
});

test('falls back to the Meta message id', async () => {
    await mirror({ wamid: 'w1' }, { clickedButton: 'Yes' });
    expect(mockUpdate.mock.calls[0][1].where).toEqual({ wamid: 'w1' });
});

test('null is a value (a cleared retry time), undefined is not', async () => {
    await mirror({ wamid: 'w1' }, { retryAfter: null, clickedButton: undefined });
    expect(mockUpdate.mock.calls[0][0]).toEqual({ retryAfter: null });
});

test('no target or nothing to write: no query', async () => {
    expect(await mirror({}, { retryCount: 1 })).toBe(0);
    expect(await mirror(null, { retryCount: 1 })).toBe(0);
    expect(await mirror({ wamid: 'w1' }, {})).toBe(0);
    expect(mockUpdate).not.toHaveBeenCalled();
});

test('a failed copy is logged and never thrown', async () => {
    const spy = jest.spyOn(console, 'error').mockImplementation(() => {});
    mockUpdate.mockRejectedValue(new Error('db down'));
    await expect(mirror({ wamid: 'w1' }, { retryCount: 1 })).resolves.toBe(0);
    expect(spy).toHaveBeenCalled();
    spy.mockRestore();
});

test('the fields are the ones migration 0009 adds', () => {
    const { COLUMNS } = require('../migrations/0009-ledger-recipient-columns');
    expect(COLUMNS.map(([n]) => n).sort()).toEqual([...FIELDS].sort());
});

describe('every writer of these fields on a MessageLog also writes the ledger row', () => {
    test('campaign send: Meta time and the inbox card', () => {
        const src = read('utils/campaignProcessor.js');
        expect(src).toMatch(/recipientExtras'\)\.mirror\(\s*\{ outboundId: sent\.outboundId, wamid: sentMessageId \}, \{ metaTimestamp/);
        expect(src).toMatch(/mirror\(\s*\{ outboundId: sent\.outboundId, wamid: sentMessageId \}, \{ inboxPayload \}\)/);
    });
    test('webhook: status time (ledger status update), retry scheduling, button click', () => {
        expect(read('services/outbound/status.js')).toMatch(/patch\.metaTimestamp = statusUpdate\.timestamp/);
        const wh = read('routes/webhook.js');
        expect(wh).toMatch(/\{ wamid: metaMessageId \}, \{ retryCount: nextRetryCount, retryAfter \}/);
        expect(wh).toMatch(/clickedButton: messageBody,/); // saved by inferReadFromReply -> recipientExtras.addClick (migration 0011)
    });
    test('retry processor: carries the retry fields onto the new ledger row in every outcome', () => {
        const src = read('utils/retryProcessor.js');
        expect(src.match(/await carry\(/g)).toHaveLength(5); // success, 131049 again, exhausted, 131026, other error
        expect(src).toMatch(/await mirror\(\{ wamid: log\.messageId \}, \{ retryAfter: nextOpen \}\)/);
    });
});

test('the ledger model leaves the large inbox card out unless asked for', () => {
    expect(read('models/OutboundMessage.js')).toMatch(/defaultScope: \{ attributes: \{ exclude: \['inboxPayload'\] \} \}/);
});
