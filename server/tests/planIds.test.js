/**
 * Plan-ids resolution helpers (services/planIds.js) — the one code path the dry
 * run, the backfill command and the model dual-write hooks all share. Pure
 * functions; no database.
 */
const { keyOf, looksLikeId, kindOfPlanName, buildIndex, resolvePlan, planIdOf } = require('../services/planIds');

const PRO = { id: '11111111-1111-4111-8111-111111111111', name: 'Pro', aliases: ['Starter Pro'] };
const BIZ = { id: '22222222-2222-4222-8222-222222222222', name: 'Business', aliases: [] };
const plans = [PRO, BIZ];

describe('keyOf', () => {
    test('trims, collapses whitespace and lower-cases', () => {
        expect(keyOf('  Pro  ')).toBe('pro');
        expect(keyOf('PRO')).toBe('pro');
        expect(keyOf('Business   Plus')).toBe('business plus');
    });
    test('handles null/undefined', () => {
        expect(keyOf(null)).toBe('');
        expect(keyOf(undefined)).toBe('');
    });
});

describe('looksLikeId', () => {
    test('recognises a UUID, rejects a name', () => {
        expect(looksLikeId(PRO.id)).toBe(true);
        expect(looksLikeId('Pro')).toBe(false);
        expect(looksLikeId('')).toBe(false);
    });
});

describe('kindOfPlanName', () => {
    test('classifies store / addon / plan', () => {
        expect(kindOfPlanName('Store: Honey Jar')).toBe('store');
        expect(kindOfPlanName('Addon: AI Bot')).toBe('addon');
        expect(kindOfPlanName('Pro')).toBe('plan');
        expect(kindOfPlanName('')).toBe('plan');
        expect(kindOfPlanName(null)).toBe('plan');
    });
});

describe('resolvePlan', () => {
    test('matches by exact name', () => {
        const r = resolvePlan('Pro', plans);
        expect(r.match).toBe('exact');
        expect(r.plan).toBe(PRO);
    });
    test('matches by id', () => {
        const r = resolvePlan(BIZ.id, plans);
        expect(r.match).toBe('id');
        expect(r.plan).toBe(BIZ);
    });
    test('matches after normalising case/space', () => {
        const r = resolvePlan('  pro ', plans);
        expect(r.match).toBe('normalised');
        expect(r.plan).toBe(PRO);
    });
    test('matches via an alias', () => {
        const r = resolvePlan('starter pro', plans);
        expect(r.match).toBe('alias');
        expect(r.plan).toBe(PRO);
    });
    test('returns none for the "Free" sentinel and unknown names', () => {
        expect(resolvePlan('Free', plans).match).toBe('none');
        expect(resolvePlan('Free', plans).plan).toBeNull();
        expect(resolvePlan('Platnum', plans).match).toBe('none');
    });
    test('returns none for null/empty', () => {
        expect(resolvePlan(null, plans).match).toBe('none');
        expect(resolvePlan('', plans).match).toBe('none');
    });
    test('flags an ambiguous normalised match', () => {
        const dup = [{ id: 'a', name: 'Pro', aliases: [] }, { id: 'b', name: 'PRO', aliases: [] }];
        const r = resolvePlan('pro', dup);
        expect(r.match).toBe('normalised');
        expect(r.ambiguous).toEqual(['Pro', 'PRO']);
    });
    test('accepts a prebuilt index', () => {
        const idx = buildIndex(plans);
        expect(resolvePlan('Business', idx).plan).toBe(BIZ);
    });
});

describe('planIdOf', () => {
    test('returns the id or null', () => {
        expect(planIdOf('Pro', plans)).toBe(PRO.id);
        expect(planIdOf('Free', plans)).toBeNull();
        expect(planIdOf('starter pro', plans)).toBe(PRO.id);
    });
});
