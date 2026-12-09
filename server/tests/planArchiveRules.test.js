const { isPlanPurchasable } = require('../utils/planRules');

const plan = (over = {}) => ({ id: 'p1', name: 'Temp', isActive: true, isPublic: true, isDefault: false, ...over });
const onIt = { planId: 'p1', plan: 'Temp' };

describe('archived plans', () => {
    test('cannot be renewed by the account already on it', () => {
        expect(isPlanPurchasable(plan({ isActive: false, isPublic: false }), onIt)).toBe(false);
    });

    test('cannot be bought by anyone else, even if it is still the default', () => {
        expect(isPlanPurchasable(plan({ isActive: false, isDefault: true }), null)).toBe(false);
    });

    test('a hidden but active plan can still be renewed by its own account', () => {
        expect(isPlanPurchasable(plan({ isPublic: false }), onIt)).toBe(true);
    });
});
