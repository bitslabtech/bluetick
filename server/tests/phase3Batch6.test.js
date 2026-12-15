// Phase 3 batch 6: plans kept in memory, cached system config for readers, template sync and product
// import read once, campaign contact statuses written per chunk (plan sections 3.6, 3.7, 7.1, 7.2).
// Each was compared with the old code on real Postgres; these tests keep the behaviour and the shape.
const fs = require('fs');
const path = require('path');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

describe('plan cache', () => {
    const mockRows = [{ id: 'p1', name: 'Basic' }, { id: 'p2', name: 'Pro' }];
    const mockHooks = {};
    const mockFindAll = jest.fn(async () => mockRows.map((r) => ({ get: () => ({ ...r }) })));
    const mockFindByPk = jest.fn(async (id) => mockRows.find((r) => r.id === id) || null);
    jest.mock('../models/Plan', () => ({
        findAll: (...a) => mockFindAll(...a),
        findByPk: (...a) => mockFindByPk(...a),
        build: (row) => ({ ...row, get: () => ({ ...row }) }),
        addHook: (name, _id, fn) => { (mockHooks[name] = mockHooks[name] || []).push(fn); },
    }));
    let cache;
    beforeEach(() => {
        process.env.PLAN_CACHE_MS = '60000';
        jest.isolateModules(() => { cache = require('../utils/planCache'); });
        mockFindAll.mockClear(); mockFindByPk.mockClear();
    });
    afterEach(() => { delete process.env.PLAN_CACHE_MS; });

    test('one read for many lookups; callers get their own copies', async () => {
        const a = await cache.getPlanById('p2');
        const b = await cache.getPlanById('p2');
        const all = await cache.getPlans();
        expect(mockFindAll).toHaveBeenCalledTimes(1);
        expect(mockFindByPk).not.toHaveBeenCalled();
        expect(a.name).toBe('Pro');
        expect(all.map((p) => p.name)).toEqual(['Basic', 'Pro']);
        a.name = 'changed';
        expect(b.name).toBe('Pro');
        expect((await cache.getPlanById('p2')).name).toBe('Pro');
        expect(await cache.getPlanById('nope')).toBeNull();
    });

    test('a plan change clears the cache', async () => {
        await cache.getPlans();
        mockHooks.afterSave.forEach((fn) => fn({}, {}));
        await cache.getPlans();
        expect(mockFindAll).toHaveBeenCalledTimes(2);
    });

    test('PLAN_CACHE_MS=0 reads the database every time', async () => {
        process.env.PLAN_CACHE_MS = '0';
        await cache.getPlanById('p1');
        await cache.getPlanById('p1');
        expect(mockFindByPk).toHaveBeenCalledTimes(2);
    });
});

test('plan resolver reads plans from the cache', () => {
    const src = read('services/accountPlan.js');
    expect(src.match(/await getPlanById\(/g)).toHaveLength(2);
    expect(src.match(/await getPlans\(\)/g)).toHaveLength(2);
    expect(src).not.toMatch(/Plan\.findAll\(\)|Plan\.findByPk\(/);
});

test('read-only config readers use the cached copy; admin saves keep a fresh read', () => {
    const cached = {
        'routes/system.js': 1, 'routes/settings.js': 1, 'routes/meta-ads.js': 3, 'routes/templates.js': 2, 'routes/chat.js': 2,
        'routes/flows.js': 1, 'routes/forms.js': 1, 'routes/landing.js': 3, 'routes/contact.js': 1, 'routes/addons.js': 1,
        'routes/contacts.js': 2, 'utils/waUsage.js': 1, 'routes/plans.js': 1, 'services/FlowRunner.js': 1,
    };
    for (const [f, n] of Object.entries(cached)) {
        expect([f, (read(f).match(/SystemConfig\.getCachedConfig\(\)/g) || []).length >= n]).toEqual([f, true]);
    }
    for (const f of ['routes/meta-ads.js', 'routes/templates.js', 'routes/chat.js', 'routes/flows.js', 'routes/forms.js', 'routes/landing.js',
        'routes/contact.js', 'routes/addons.js', 'routes/contacts.js', 'utils/waUsage.js', 'services/FlowRunner.js']) {
        expect([f, /SystemConfig\.getConfig\(\)/.test(read(f))]).toEqual([f, false]);
    }
    expect(read('routes/system.js')).toMatch(/router\.get\('\/status', auth, async \(req, res\) => \{\s+try \{\s+const config = await SystemConfig\.getCachedConfig\(\);/);
});

test('template sync reads the account templates once', () => {
    const src = read('routes/templates.js');
    expect(src).toMatch(/for \(const t of await Template\.findAll\(\{ where: \{ userId: req\.user\.id \} \}\)\)/);
    expect(src).not.toMatch(/const existing = await Template\.findOne\(/);
    expect(src).toMatch(/existingByKey\.set\(keyOf\(mt\.name, mt\.language\), created\);/);
});

test('product import checks slugs in memory', () => {
    const src = read('routes/wastore.js');
    expect(src).toMatch(/attributes: \['sku', 'slug'\], raw: true/);
    expect(src).toMatch(/while \(usedSlugs\.has\(slug\)\) slug = /);
    expect(src).not.toMatch(/await WaProduct\.findOne\(\{ where: \{ storeId: store\.id, slug \} \}\)/);
});

test('campaign: contact statuses written once per chunk; the recipient is the ledger row (no MessageLogs write, Phase 5e.3)', () => {
    const src = read('utils/campaignProcessor.js');
    expect(src).toMatch(/markActiveIds\.push\(contact\.id\)/);
    expect(src).toMatch(/markNotOnWaIds\.push\(contact\.id\)/);
    expect(src).toMatch(/await Contact\.update\(\{ status: 'Not on WhatsApp' \}, \{ where: \{ id: markNotOnWaIds \} \}\)/);
    expect(src).toMatch(/where: \{ id: markActiveIds, status: \{ \[require\('sequelize'\)\.Op\.ne\]: 'Active' \} \}/);
    expect(src).not.toMatch(/MessageLog\.create\(/);
});
