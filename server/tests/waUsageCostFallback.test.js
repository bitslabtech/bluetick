// pricing_analytics: when Meta refuses the COST metric (code 10), the sync must fall back to
// volume-only, store the counts and report costMissing instead of failing the whole sync.
jest.mock('axios');
jest.mock('../models/User', () => ({ findByPk: jest.fn() }));
jest.mock('../models/Settings', () => ({ findOne: jest.fn() }));
jest.mock('../models/WaUsageDaily', () => ({ destroy: jest.fn(), bulkCreate: jest.fn(), findAll: jest.fn() }));
jest.mock('../models/SystemConfig', () => ({ getConfig: jest.fn() }));
jest.mock('../services/outbound/metrics', () => ({ byFeature: jest.fn(async () => ({ byFeature: [], loggedDelivered: 0 })) }));

const axios = require('axios');
const Settings = require('../models/Settings');
const WaUsageDaily = require('../models/WaUsageDaily');
const SystemConfig = require('../models/SystemConfig');
const { syncRange, getUsageSummary } = require('../utils/waUsage');

const denied = () => Object.assign(new Error('403'), {
    response: { data: { error: { code: 10, message: 'Application does not have permission for this action' } } }
});
const point = { start: 1795977000, pricing_category: 'UTILITY', pricing_type: 'REGULAR', country: 'IN', volume: 4 };

beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(console, 'error').mockImplementation(() => {});
});

test('falls back to VOLUME when COST is refused', async () => {
    Settings.findOne.mockResolvedValue({ metaAccessToken: 't', metaBusinessAccountId: 'waba-1' });
    axios.get.mockImplementation(async (url, { params }) => {
        if (params.fields === 'currency') return { data: { currency: 'INR' } };
        if (params.fields.includes('"COST"')) throw denied();
        return { data: { pricing_analytics: { data: [{ data_points: [point] }] } } };
    });

    const r = await syncRange('u1', '2026-12-01', '2026-12-02');

    expect(r).toMatchObject({ ok: true, rows: 1, costMissing: true });
    expect(WaUsageDaily.bulkCreate).toHaveBeenCalledWith([expect.objectContaining({ volume: 4, pricingCategory: 'UTILITY' })]);

    // Second sync for the same WABA skips the COST request entirely.
    axios.get.mockClear();
    await syncRange('u1', '2026-12-01', '2026-12-02');
    const analyticsCalls = axios.get.mock.calls.filter(([, o]) => o.params.fields.startsWith('pricing_analytics'));
    expect(analyticsCalls).toHaveLength(1);
    expect(analyticsCalls[0][1].params.fields).not.toContain('"COST"');
});

test('other Meta errors still fail the sync with the real message', async () => {
    Settings.findOne.mockResolvedValue({ metaAccessToken: 't', metaBusinessAccountId: 'waba-2' });
    axios.get.mockImplementation(async (url, { params }) => {
        if (params.fields === 'currency') return { data: {} };
        throw Object.assign(new Error('400'), { response: { data: { error: { code: 100, message: 'Invalid parameter' } } } });
    });

    const r = await syncRange('u2', '2026-12-01', '2026-12-02');
    expect(r).toEqual({ ok: false, reason: 'meta_error', detail: 'Invalid parameter' });
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining('Invalid parameter'));
});

test('estimates spend from the Superadmin rate card plus GST when Meta withholds COST', async () => {
    Settings.findOne.mockResolvedValue({ metaAccessToken: 't', metaBusinessAccountId: 'waba-3' });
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
    // 100 x 0.8631 + 10 x 0.115 + (1200 - 1000 free) x 0.115 = 86.31 + 1.15 + 23
    expect(s.totals.spend).toBeCloseTo(110.46, 4);
    expect(s.totals.gst).toBeCloseTo(19.8828, 4);
    expect(s.totals.payable).toBeCloseTo(130.3428, 4);
    expect(s.totals.free).toBe(1050);
    expect(s.totals.paid).toBe(315);
});

test('never asks Meta for days older than its 1-year window', async () => {
    const { ymd, MAX_RANGE_DAYS } = require('../utils/waUsage');
    Settings.findOne.mockResolvedValue({ metaAccessToken: 't', metaBusinessAccountId: 'waba-4' });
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
