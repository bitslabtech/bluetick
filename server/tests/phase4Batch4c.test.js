/**
 * Database plan, Phase 4.4c: store views are counted in memory and written once a minute in one
 * statement (services/storeViewCounter.js). (The view route, the 410 on the old store GETs and
 * the real UPDATE were checked on a real Postgres.)
 */
const mockQuery = jest.fn();
jest.mock('../config/database', () => ({ sequelize: { query: (...a) => mockQuery(...a) } }));

const counter = require('../services/storeViewCounter');

const A = '11111111-1111-1111-1111-111111111111';
const B = '22222222-2222-2222-2222-222222222222';

beforeEach(() => { mockQuery.mockReset(); counter._pendingForTests.clear(); });

test('nothing counted: no query', async () => {
    expect(await counter.flush()).toBe(0);
    expect(mockQuery).not.toHaveBeenCalled();
});

test('views of several stores: one UPDATE with each store and its count', async () => {
    mockQuery.mockResolvedValue([[], 2]);
    counter.countView(A); counter.countView(A); counter.countView(B); counter.countView(null);
    expect(await counter.flush()).toBe(2);
    expect(mockQuery).toHaveBeenCalledTimes(1);
    const [sql, { replacements }] = mockQuery.mock.calls[0];
    expect(sql).toMatch(/^UPDATE "WaStores" AS s SET "views" = COALESCE\(s\."views", 0\) \+ v\.n FROM \(VALUES/);
    expect(sql).not.toMatch(/updatedAt/);
    expect(replacements).toEqual({ id0: A, n0: 2, id1: B, n1: 1 });
    expect(counter._pendingForTests.size).toBe(0);
});

test('a failed write keeps the counts for the next one', async () => {
    mockQuery.mockRejectedValueOnce(new Error('down'));
    jest.spyOn(console, 'error').mockImplementation(() => {});
    counter.countView(A); counter.countView(A);
    expect(await counter.flush()).toBe(0);
    counter.countView(A);
    mockQuery.mockResolvedValue([[], 1]);
    await counter.flush();
    expect(mockQuery.mock.calls[1][1].replacements).toEqual({ id0: A, n0: 3 });
    console.error.mockRestore();
});
