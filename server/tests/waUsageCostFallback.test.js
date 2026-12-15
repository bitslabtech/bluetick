// pricing_analytics: when Meta refuses the COST metric (code 10), the sync must fall back to
// volume-only, store the counts and report costMissing instead of failing the whole sync.
jest.mock('axios');
jest.mock('../models/User', () => ({ findByPk: jest.fn() }));
jest.mock('../models/Settings', () => ({ findOne: jest.fn() }));
jest.mock('../models/WhatsappAccount', () => ({ findOne: jest.fn(async () => null), create: jest.fn() })); // no copy yet: credentials use the old columns (Phase 5a.2)
jest.mock('../models/WaUsageDaily', () => ({ destroy: jest.fn(), bulkCreate: jest.fn(), findAll: jest.fn() }));
// getConfig and getCachedConfig share one stub (waUsage reads the cached copy since Phase 3 batch 6)
jest.mock('../models/SystemConfig', () => { const read = jest.fn(); return { getConfig: read, getCachedConfig: read }; });
jest.mock('../services/outbound/metrics', () => ({ byFeature: jest.fn(async () => ({ byFeature: [], loggedDelivered: 0 })) }));
jest.mock('../config/database', () => ({ sequelize: { transaction: jest.fn(async (fn) => fn({ id: 'tx' })), query: jest.fn() } }));

const axios = require('axios');
const Settings = require('../models/Settings');
const WhatsappAccount = require('../models/WhatsappAccount');
const WaUsageDaily = require('../models/WaUsageDaily');
const SystemConfig = require('../models/SystemConfig');
const { syncRange, getUsageSummary } = require('../utils/waUsage');

const denied = () => Object.assign(new Error('403'), {
    response: { data: { error: { code: 10, message: 'Application does not have permission for this action' } } }
});
const point = { start: Date.UTC(2026, 11, 1, 7) / 1000, pricing_category: 'UTILITY', pricing_type: 'REGULAR', country: 'IN', volume: 4 };

beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(console, 'error').mockImplementation(() => {});
});

test('falls back to VOLUME when COST is refused', async () => {
    WhatsappAccount.findOne.mockResolvedValue({ accessToken: 't', wabaId: 'waba-1', phoneNumberId: null }); // a WABA without a number (Phase 5a)
    axios.get.mockImplementation(async (url, { params }) => {
        if (params.fields === 'currency') return { data: { currency: 'INR' } };
        if (params.fields.includes('"COST"')) throw denied();
        return { data: { pricing_analytics: { data: [{ data_points: [point] }] } } };
    });

    const r = await syncRange('u1', '2026-12-01', '2026-12-02');

    expect(r).toMatchObject({ ok: true, rows: 1, costMissing: true });
    expect(WaUsageDaily.bulkCreate).toHaveBeenCalledWith([expect.objectContaining({ volume: 4, pricingCategory: 'UTILITY' })], expect.anything());

    // Second sync for the same WABA skips the COST request entirely.
    axios.get.mockClear();
    await syncRange('u1', '2026-12-01', '2026-12-02');
    const analyticsCalls = axios.get.mock.calls.filter(([, o]) => o.params.fields.startsWith('pricing_analytics'));
    expect(analyticsCalls).toHaveLength(1);
    expect(analyticsCalls[0][1].params.fields).not.toContain('"COST"');
});

test('other Meta errors still fail the sync with the real message', async () => {
    WhatsappAccount.findOne.mockResolvedValue({ accessToken: 't', wabaId: 'waba-2', phoneNumberId: null }); // a WABA without a number (Phase 5a)
    axios.get.mockImplementation(async (url, { params }) => {
        if (params.fields === 'currency') return { data: {} };
        throw Object.assign(new Error('400'), { response: { data: { error: { code: 100, message: 'Invalid parameter' } } } });
    });

    const r = await syncRange('u2', '2026-12-01', '2026-12-02');
    expect(r).toEqual({ ok: false, reason: 'meta_error', detail: 'Invalid parameter' });
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining('Invalid parameter'));
});

test('estimates spend from the Superadmin rate card plus GST, using Meta\'s own free/paid split', async () => {
    WhatsappAccount.findOne.mockResolvedValue({ accessToken: 't', wabaId: 'waba-3', phoneNumberId: null }); // a WABA without a number (Phase 5a)
    axios.get.mockImplementation(async (url, { params }) => {
        if (params.fields === 'currency') return { data: { currency: 'INR' } };
        if (params.fields.includes('"COST"')) throw denied();
        return { data: { pricing_analytics: { data: [] } } };
    });
    SystemConfig.getConfig.mockResolvedValue({ settings: { metaRatesCache: {
        currency: 'INR', country: 'India', gstPercent: 18, serviceAfterFree: 0.115,
        rates: { marketing: '0.8631', utility: '0.115', authentication: '0.115', service: 'Free' }
    } } });
    const rows = [
        { id: 1, date: '2026-11-03', pricingCategory: 'MARKETING', pricingType: 'REGULAR', country: 'IN', volume: 100, cost: 0, currency: 'INR' },
        { id: 2, date: '2026-11-03', pricingCategory: 'UTILITY', pricingType: 'REGULAR', country: 'IN', volume: 10, cost: 0, currency: 'INR' },
        { id: 3, date: '2026-11-04', pricingCategory: 'SERVICE', pricingType: 'REGULAR', country: 'IN', volume: 1200, cost: 0, currency: 'INR' },
        { id: 4, date: '2026-11-04', pricingCategory: 'SERVICE', pricingType: 'FREE_CUSTOMER_SERVICE', country: 'IN', volume: 50, cost: 0, currency: 'INR' },
        { id: 5, date: '2026-11-05', pricingCategory: 'MARKETING', pricingType: 'REGULAR', country: 'US', volume: 5, cost: 0, currency: 'INR' },
    ];
    WaUsageDaily.findAll.mockImplementation(async ({ where }) =>
        where.pricingCategory === 'SERVICE' ? rows.filter(r => r.pricingCategory === 'SERVICE') : rows);

    const s = await getUsageSummary('u3', '2026-11-01', '2026-11-30');

    expect(s.costSource).toBe('rate_card');
    expect(s.gstPercent).toBe(18);
    expect(s.unpricedVolume).toBe(5);                       // US marketing: no rate for that country
    // Meta already applied the free tier: its REGULAR service messages are all charged.
    // 100 x 0.8631 + 10 x 0.115 + 1200 x 0.115 = 86.31 + 1.15 + 138
    expect(s.totals.spend).toBeCloseTo(225.46, 4);
    expect(s.totals.gst).toBeCloseTo(40.5828, 4);
    expect(s.totals.payable).toBeCloseTo(266.0428, 4);
    expect(s.totals.free).toBe(50);
    expect(s.totals.paid).toBe(1315);
    expect(s.freeAllowance).toMatchObject({ month: '2026-11', used: 50, charged: 1200 });
});

test('never asks Meta for days older than its 1-year window', async () => {
    const { ymd, MAX_RANGE_DAYS } = require('../utils/waUsage');
    WhatsappAccount.findOne.mockResolvedValue({ accessToken: 't', wabaId: 'waba-4', phoneNumberId: null }); // a WABA without a number (Phase 5a)
    axios.get.mockImplementation(async (url, { params }) => {
        if (params.fields === 'currency') return { data: { currency: 'INR' } };
        return { data: { pricing_analytics: { data: [] } } };
    });
    SystemConfig.getConfig.mockResolvedValue({ settings: {} });
    WaUsageDaily.findAll.mockResolvedValue([]);

    const oldest = ymd(new Date(Date.now() - MAX_RANGE_DAYS * 86400000));
    const s = await getUsageSummary('u4', '2020-01-15', ymd(new Date()));

    expect(s.range.from).toBe(oldest);
    const starts = axios.get.mock.calls
        .map(([, o]) => o.params.fields.match(/pricing_analytics\.start\((\d+)\)/)?.[1])
        .filter(Boolean).map(Number);
    expect(Math.min(...starts)).toBeGreaterThanOrEqual(Math.floor(new Date(`${oldest}T00:00:00Z`).getTime() / 1000));
});

const rateCard = () => SystemConfig.getConfig.mockResolvedValue({ settings: { metaRatesCache: {
    currency: 'INR', country: 'India', gstPercent: 18, serviceAfterFree: 0.115,
    rates: { marketing: '0.8631', utility: '0.115', authentication: '0.115', service: 'Free' }
} } });
const volumeOnly = (points) => axios.get.mockImplementation(async (url, { params }) => {
    if (params.fields === 'currency') return { data: { currency: 'INR' } };
    if (params.fields === 'display_phone_number') return { data: { display_phone_number: '+91 98765 43210' } };
    if (params.fields.includes('"COST"')) throw denied();
    return { data: { pricing_analytics: { data: [{ data_points: points }] } } };
});

test('1,500 inbox replies in a month: 1,000 free (Meta\'s free tier) and 500 charged', async () => {
    WhatsappAccount.findOne.mockResolvedValue({ accessToken: 't', wabaId: 'waba-5', phoneNumberId: null }); // a WABA without a number (Phase 5a)
    volumeOnly([]);
    rateCard();
    const rows = [
        { id: 1, date: '2026-11-10', pricingCategory: 'SERVICE', pricingType: 'FREE_CUSTOMER_SERVICE', country: 'IN', volume: 1000, cost: 0, currency: 'INR' },
        { id: 2, date: '2026-11-20', pricingCategory: 'SERVICE', pricingType: 'REGULAR', country: 'IN', volume: 500, cost: 0, currency: 'INR' },
    ];
    WaUsageDaily.findAll.mockResolvedValue(rows);
    const s = await getUsageSummary('u5', '2026-11-01', '2026-11-30');
    expect(s.totals).toMatchObject({ volume: 1500, free: 1000, paid: 500 });
    expect(s.totals.spend).toBeCloseTo(57.5, 4);
    expect(s.totals.payable).toBeCloseTo(67.85, 4);
    expect(s.freeAllowance).toMatchObject({ used: 1000, limit: 1000, charged: 500 });
});

test('a Meta day returned by two requests is counted once; a day starting before the window is left out', async () => {
    WhatsappAccount.findOne.mockResolvedValue({ accessToken: 't', wabaId: 'waba-6', phoneNumberId: null }); // a WABA without a number (Phase 5a)
    const at7 = (d) => Date.UTC(2026, 10, d, 7) / 1000; // Meta's days start 07:00 UTC (midnight Pacific)
    const pt = (d, volume) => ({ start: at7(d), end: at7(d + 1), pricing_category: 'MARKETING', pricing_type: 'REGULAR', country: 'IN', volume });
    volumeOnly([pt(0, 9), pt(30, 50)]); // every 30-day request also returns the day that spans the boundary
    await syncRange('u6', '2026-11-01', '2026-12-02');
    const stored = WaUsageDaily.bulkCreate.mock.calls[0][0];
    expect(stored.map(r => [r.date, r.volume])).toEqual([['2026-11-30', 50]]);
    expect(stored[0].periodStart.toISOString()).toBe('2026-11-30T07:00:00.000Z');
});

test('only the connected number is kept, and rows record the WhatsApp account and number', async () => {
    WhatsappAccount.findOne.mockResolvedValue({ ownerId: 'u7', source: 'settings', accessToken: 't', wabaId: 'waba-7', phoneNumberId: 'pn-7' });
    const p = (phone, volume) => ({ start: Date.UTC(2026, 10, 3) / 1000, pricing_category: 'UTILITY', pricing_type: 'REGULAR', country: 'IN', phone_number: phone, volume });
    volumeOnly([p('919876543210', 4), p('919999999999', 70)]);
    await syncRange('u7', '2026-11-01', '2026-11-05');
    const analytics = axios.get.mock.calls.map(([, o]) => o.params.fields).find(f => f.startsWith('pricing_analytics'));
    expect(analytics).toContain('"PHONE"');
    expect(WaUsageDaily.bulkCreate.mock.calls[0][0]).toEqual([
        expect.objectContaining({ volume: 4, wabaId: 'waba-7', phoneNumberId: 'pn-7' })
    ]);
});

test('the window is replaced inside one locked transaction', async () => {
    const { sequelize } = require('../config/database');
    WhatsappAccount.findOne.mockResolvedValue({ accessToken: 't', wabaId: 'waba-8', phoneNumberId: null }); // a WABA without a number (Phase 5a)
    volumeOnly([{ start: Date.UTC(2026, 10, 3) / 1000, pricing_category: 'UTILITY', pricing_type: 'REGULAR', country: 'IN', volume: 1 }]);
    await syncRange('u8', '2026-11-01', '2026-11-05');
    expect(sequelize.query).toHaveBeenCalledWith(expect.stringContaining('pg_advisory_xact_lock'), expect.objectContaining({ transaction: { id: 'tx' } }));
    expect(WaUsageDaily.destroy).toHaveBeenCalledWith(expect.objectContaining({ transaction: { id: 'tx' } }));
    expect(WaUsageDaily.bulkCreate).toHaveBeenCalledWith(expect.any(Array), { transaction: { id: 'tx' } });
});

test('by-feature counts use the same hours as Meta\'s days', async () => {
    const metrics = require('../services/outbound/metrics');
    WhatsappAccount.findOne.mockResolvedValue({ accessToken: 't', wabaId: 'waba-9', phoneNumberId: null }); // a WABA without a number (Phase 5a)
    volumeOnly([]);
    SystemConfig.getConfig.mockResolvedValue({ settings: {} });
    WaUsageDaily.findAll.mockResolvedValue([
        { id: 1, date: '2026-11-03', periodStart: new Date('2026-11-03T08:00:00Z'), pricingCategory: 'UTILITY', pricingType: 'REGULAR', country: 'IN', volume: 3, cost: 0 }
    ]);
    const s = await getUsageSummary('u9', '2026-11-01', '2026-11-30');
    expect(s.dayOffsetMinutes).toBe(480);
    const { start, end } = metrics.byFeature.mock.calls[0][0];
    expect(start.toISOString()).toBe('2026-11-01T08:00:00.000Z');
    expect(end.toISOString()).toBe('2026-12-01T08:00:00.000Z');
});
