/**
 * Per-member feature gating (#3): the owner's menu_* toggle on a team member, enforced on
 * the server for the Meta Ads Maker (menu_meta_ads) and CTWA (menu_ctwa) endpoints.
 */
const { hasFeatureAccess } = require('../config/permissions');
const requireFeature = require('../middleware/requireFeature');

describe('hasFeatureAccess', () => {
    const owner = { parentUserId: null, teamRole: 'owner' };
    const platformAdmin = { isAdmin: true, parentUserId: 'p1', teamRole: 'viewer' };
    const adminMember = { parentUserId: 'p1', teamRole: 'admin', teamPermissions: [] };

    test('workspace owner always has access', () => {
        expect(hasFeatureAccess(owner, 'menu_meta_ads')).toBe(true);
    });
    test('platform admin always has access even as a team member', () => {
        expect(hasFeatureAccess(platformAdmin, 'menu_meta_ads')).toBe(true);
    });
    test('admin team member has access without the toggle', () => {
        expect(hasFeatureAccess(adminMember, 'menu_meta_ads')).toBe(true);
    });
    test('custom member WITH the toggle has access', () => {
        const m = { parentUserId: 'p1', teamRole: 'custom', teamPermissions: ['menu_dashboard', 'menu_meta_ads'] };
        expect(hasFeatureAccess(m, 'menu_meta_ads')).toBe(true);
    });
    test('custom member WITHOUT the toggle is denied', () => {
        const m = { parentUserId: 'p1', teamRole: 'custom', teamPermissions: ['menu_dashboard'] };
        expect(hasFeatureAccess(m, 'menu_meta_ads')).toBe(false);
    });
    test('the toggle is feature-specific (ctwa toggle does not grant meta ads)', () => {
        const m = { parentUserId: 'p1', teamRole: 'custom', teamPermissions: ['menu_ctwa'] };
        expect(hasFeatureAccess(m, 'menu_meta_ads')).toBe(false);
        expect(hasFeatureAccess(m, 'menu_ctwa')).toBe(true);
    });
    test('missing / non-array teamPermissions denies a team member', () => {
        expect(hasFeatureAccess({ parentUserId: 'p1', teamRole: 'editor' }, 'menu_meta_ads')).toBe(false);
    });
});

describe('requireFeature middleware', () => {
    const run = (user, menuKey = 'menu_meta_ads') => {
        const req = { user };
        let status = null, body = null, nexted = false;
        const res = {
            status(s) { status = s; return this; },
            json(b) { body = b; return this; },
        };
        requireFeature(menuKey)(req, res, () => { nexted = true; });
        return { status, body, nexted };
    };

    test('no user -> 401 SESSION_INVALID', () => {
        const r = run(undefined);
        expect(r.status).toBe(401);
        expect(r.body.code).toBe('SESSION_INVALID');
        expect(r.nexted).toBe(false);
    });
    test('owner -> next()', () => {
        const r = run({ parentUserId: null, teamRole: 'owner' });
        expect(r.nexted).toBe(true);
        expect(r.status).toBe(null);
    });
    test('custom member without toggle -> 403 FORBIDDEN naming the feature', () => {
        const r = run({ parentUserId: 'p1', teamRole: 'custom', teamPermissions: [] });
        expect(r.status).toBe(403);
        expect(r.body.code).toBe('FORBIDDEN');
        expect(r.body.requiredFeature).toBe('menu_meta_ads');
        expect(r.nexted).toBe(false);
    });
    test('custom member with toggle -> next()', () => {
        const r = run({ parentUserId: 'p1', teamRole: 'custom', teamPermissions: ['menu_meta_ads'] });
        expect(r.nexted).toBe(true);
    });
});
