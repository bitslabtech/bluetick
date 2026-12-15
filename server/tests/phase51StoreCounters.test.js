// Phase 5.1: POS and online order numbers come from a per-store counter inside the order's transaction.
const fs = require('fs');
const path = require('path');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

const mockQuery = jest.fn();
jest.mock('../config/database', () => ({ sequelize: { query: (...a) => mockQuery(...a), define: () => ({}) } }));
jest.mock('../models/WaStoreCounter', () => ({}));
const { nextSequence, nextOrderNumber, retryOnSerializationFailure } = require('../services/storeCounters');

beforeEach(() => mockQuery.mockReset());

describe('nextOrderNumber', () => {
    test('prefix + starting number + sequence - 1, padded to 4 digits like the old COUNT-based number', async () => {
        mockQuery.mockResolvedValue([[{ value: 1 }]]);
        expect(await nextOrderNumber('s1', 'pos', { prefix: 'POS-', startSeq: 1001 }, 't')).toBe('POS-1001');
        mockQuery.mockResolvedValue([[{ value: 6 }]]);
        expect(await nextOrderNumber('s1', 'online', { prefix: 'ORD-', startSeq: 1 }, 't')).toBe('ORD-0006');
    });
    test('one statement in the order transaction, seeded from the store\'s current count', async () => {
        mockQuery.mockResolvedValue([[{ value: 1 }]]);
        await nextSequence('s1', 'pos', 'TX');
        const [sql, opts] = mockQuery.mock.calls[0];
        expect(sql).toMatch(/INSERT INTO "WaStoreCounters"[\s\S]*SELECT COUNT\(\*\)::int FROM "WaOrders"[\s\S]*ON CONFLICT \("storeId", "kind"\) DO UPDATE SET "value" = "WaStoreCounters"\."value" \+ 1/);
        expect(opts.transaction).toBe('TX');
        expect(opts.replacements).toEqual({ storeId: 's1', kind: 'pos' });
    });
    test('only the two order kinds', async () => {
        await expect(nextSequence('s1', 'x')).rejects.toThrow(/Unknown order kind/);
    });
});

describe('retryOnSerializationFailure', () => {
    const fail = () => Object.assign(new Error('could not serialize'), { parent: { code: '40001' } });
    test('retries a serialization failure and returns the later result', async () => {
        const run = jest.fn().mockRejectedValueOnce(fail()).mockResolvedValueOnce('ok');
        expect(await retryOnSerializationFailure(run)).toBe('ok');
        expect(run).toHaveBeenCalledTimes(2);
    });
    test('gives up after 3 tries and passes other errors on at once', async () => {
        const always = jest.fn().mockRejectedValue(fail());
        await expect(retryOnSerializationFailure(always)).rejects.toThrow(/serialize/);
        expect(always).toHaveBeenCalledTimes(3);
        const other = jest.fn().mockRejectedValue(new Error('nope'));
        await expect(retryOnSerializationFailure(other)).rejects.toThrow('nope');
        expect(other).toHaveBeenCalledTimes(1);
    });
});

test('both order routes use the counter, and POS saves number and order in one transaction', () => {
    const src = read('routes/wastore.js');
    expect(src).not.toMatch(/WaOrder\.count\(\{ where: \{ storeId, source: 'online' \}/);
    expect(src).not.toMatch(/WaOrder\.count\(\{ where: \{ storeId: store\.id, source: 'pos' \}/);
    expect(src).toMatch(/nextOrderNumber\(\s*storeId, 'online'/);
    expect(src).toMatch(/nextOrderNumber\(\s*store\.id, 'pos'[\s\S]*?WaOrder\.create\([\s\S]*?\{ transaction: t \}\)/);
    expect(src).toMatch(/retryOnSerializationFailure\(\(\) => sequelize\.transaction\(\{ isolationLevel: 'SERIALIZABLE' \}/);
});

test('admin NFC orders list asks for a column that exists (Users.phone, replied as phoneNumber)', () => {
    const src = read('routes/adminNfc.js');
    expect(src).toMatch(/attributes: \['id', 'name', 'email', \['phone', 'phoneNumber'\]\]/);
    expect(read('migrations/expected-schema.txt')).toMatch(/^column Users\.phone /m);
    expect(read('migrations/expected-schema.txt')).not.toMatch(/^column Users\.phoneNumber /m);
});
