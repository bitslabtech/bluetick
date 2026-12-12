/**
 * Superadmin Dashboard, "All" range: the daily message graph was cut 400 days after the range's
 * start (1 Jan 2000), so it showed 2000-2001 with 0 messages and never reached today.
 * Found on staging. The database is stubbed: only the day buckets matter here.
 */
jest.mock('../config/database', () => ({ sequelize: { query: jest.fn() } }));
const { sequelize } = require('../config/database');
const { series, dailyStart } = require('../services/outbound/metrics');

const TZ = 'Asia/Kolkata';
const end = new Date('2026-12-09T13:00:00Z');
const allRange = { start: new Date('2000-01-01T00:00:00Z'), end, scope: {} };
const row = (bucket, sent) => ({ bucket, attempted: sent, sent, delivered: sent, read: 0, clicked: 0, failed: 0 });

test('"All": the graph starts at the first day with messages and ends today', async () => {
    sequelize.query.mockResolvedValue([row('2026-11-20', 3), row('2026-12-09', 1)]);
    const out = await series(allRange, TZ, 'day');
    expect(out[0].date).toBe('2026-11-20');
    expect(out[out.length - 1].date).toBe('2026-12-09');
    expect(out.reduce((s, p) => s + p.messages, 0)).toBe(4);
});

test('"All" with no messages shows the last 30 days', async () => {
    sequelize.query.mockResolvedValue([]);
    const out = await series(allRange, TZ, 'day');
    expect(out).toHaveLength(30);
    expect(out[out.length - 1].date).toBe('2026-12-09');
});

test('data older than 400 days: the latest 400 days are kept, ending today', async () => {
    sequelize.query.mockResolvedValue([row('2019-05-01', 2), row('2026-12-09', 1)]);
    const out = await series(allRange, TZ, 'day');
    expect(out).toHaveLength(400);
    expect(out[out.length - 1].date).toBe('2026-12-09');
});

test('a normal range (30 days) is unchanged', () => {
    const start = new Date('2026-11-09T18:30:00Z');
    expect(dailyStart({ start, end }, { '2026-12-01': {} }, TZ)).toBe(start);
});
