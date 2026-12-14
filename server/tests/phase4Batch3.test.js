/**
 * Database plan, Phase 4.3: GET requests that write.
 *  - GET /api/settings reads the user row only when a WhatsApp field is missing.
 *  - GET /api/meta-ads/insights saves a campaign only when Meta's numbers changed.
 *  - /settings/sync-whatsapp-profile is a POST (GET kept for one release); silent adds no log.
 *  - GET /api/referrals/stats creates a missing code with a conditional update.
 * (Old vs new were also compared on a real Postgres: same replies, fewer queries.)
 */
const fs = require('fs');
const path = require('path');

const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

describe('settings GET', () => {
    const src = read('routes/settings.js');
    test('the user row is read only when a field is missing, and only 3 columns', () => {
        expect(src).toMatch(/const needsHeal = !settings\.metaPhoneNumberId \|\| !settings\.metaBusinessAccountId \|\| !settings\.metaAccessToken;/);
        expect(src).toMatch(/needsHeal\s*\?\s*await User\.findByPk\(req\.user\.id, \{ attributes: \['id', 'metaPhoneNumberId', 'wabaId', 'fbAccessToken'\] \}\)\s*:\s*null/);
    });
    test('profile sync is a POST; the GET stays for old tabs; silent skips the log', () => {
        expect(src).toMatch(/router\.post\('\/sync-whatsapp-profile', auth, syncWhatsAppProfile\)/);
        expect(src).toMatch(/router\.get\('\/sync-whatsapp-profile', auth, syncWhatsAppProfile\)/);
        expect(src).toMatch(/if \(!\(req\.body && req\.body\.silent === true\)\) \{\s*await logActivity/);
    });
});

describe('referral code', () => {
    test('a missing code is filled only while still empty', () => {
        const src = read('routes/referrals.js');
        expect(src).toMatch(/User\.update\(\{ referralCode: code \}, \{ where: \{ id: user\.id, referralCode: null \} \}\)/);
        expect(src).toMatch(/await user\.reload\(\{ attributes: \['referralCode'\] \}\)/);
    });
});

describe('ads insights', () => {
    const src = read('routes/meta-ads.js');
    test('saves only when the numbers changed, and does not read the campaigns twice', () => {
        expect(src).toMatch(/if \(!same\) \{\s*await campaign\.update\(\{ insights \}\);\s*\} else \{\s*campaign\.setDataValue\('insights', insights\);/);
        expect(src).toMatch(/const updatedCampaigns = campaigns;/);
    });

    // The comparison itself, as the route does it
    const same = (insights, storedAll) => {
        const { updatedAt: _n, ...fresh } = insights;
        const { updatedAt: _o, ...stored } = storedAll || {};
        return Object.keys(fresh).length === Object.keys(stored).length
            && Object.keys(fresh).every((k) => String(fresh[k]) === String(stored[k]));
    };
    const base = { impressions: 100, clicks: 5, spend: 12.5, ctr: '5.00', cpc: '2.50', reach: 90, frequency: '1.10' };
    test('same numbers, new time → same', () => {
        expect(same({ ...base, updatedAt: 'b' }, { ...base, updatedAt: 'a' })).toBe(true);
    });
    test('one number changed → not the same', () => {
        expect(same({ ...base, clicks: 7, updatedAt: 'b' }, { ...base, updatedAt: 'a' })).toBe(false);
    });
    test('nothing stored yet → not the same', () => {
        expect(same({ ...base, updatedAt: 'b' }, {})).toBe(false);
        expect(same({ ...base, updatedAt: 'b' }, null)).toBe(false);
    });
});
