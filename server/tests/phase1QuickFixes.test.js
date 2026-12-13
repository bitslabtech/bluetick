/**
 * Phase 1 quick fixes (DB_OPTIMIZATION_PLAN.md section 5):
 *   5.22 platform templates are for superadmins only (they were open to every signed-in user)
 *   5.19 the abandoned-cart job only reads orders that can still get a reminder
 *   5.7  the public form view finds branding through the platform owner, not a missing Users.role column
 * No database: models are stubbed. The cart query was also checked on real Postgres by hand.
 */
const express = require('express');
const request = require('supertest');

jest.mock('../middleware/auth', () => (req, res, next) => {
    req.user = { id: req.headers['x-user'] || 'u1', isAdmin: req.headers['x-admin'] === 'yes' };
    next();
});
const mockTemplates = jest.fn(async () => [{ name: 'otp_login' }]);
jest.mock('../models/Template', () => ({ findAll: (...a) => mockTemplates(...a) }));
jest.mock('../models/Settings', () => ({}));
jest.mock('../models/User', () => ({}));
jest.mock('../models/SystemNotification', () => ({}));
jest.mock('../models/SystemConfig', () => ({ getCachedConfig: async () => ({ settings: { linkedAdminUserId: 'crm-1' } }) }));
jest.mock('../utils/logger', () => jest.fn());
jest.mock('../socket', () => ({ getIo: () => null }));
jest.mock('../utils/planLimits', () => ({}));
jest.mock('../utils/storageProvider', () => {
    const provider = () => ({ single: () => (req, res, next) => next() });
    provider.whatsappMediaFilter = () => true;
    provider.whatsappRegularMediaFilter = () => true;
    return provider;
});
jest.mock('../utils/platformAccount', () => ({
    getPlatformOwner: async () => ({ id: 'owner-1' }),
    getPlatformSettings: async () => ({ appName: 'OneDash' }),
}));
jest.mock('../config/database', () => ({ sequelize: { literal: (sql) => ({ literal: sql }) } }));

describe('5.22 platform templates', () => {
    const app = express();
    app.use(express.json());
    app.use('/api/templates', require('../routes/templates'));

    test('a signed-in user who is not a superadmin gets 403 and nothing is read', async () => {
        jest.spyOn(console, 'log').mockImplementation(() => {});
        mockTemplates.mockClear();
        const res = await request(app).get('/api/templates/system');
        expect(res.status).toBe(403);
        expect(mockTemplates).not.toHaveBeenCalled();
        expect((await request(app).post('/api/templates/system-sync')).status).toBe(403);
        console.log.mockRestore();
    });

    test('a superadmin gets the linked CRM account\'s templates', async () => {
        const res = await request(app).get('/api/templates/system').set('x-admin', 'yes');
        expect(res.status).toBe(200);
        expect(res.body).toEqual([{ name: 'otp_login' }]);
        expect(mockTemplates.mock.calls.at(-1)[0].where).toEqual({ userId: 'crm-1' });
    });
});

describe('5.19 abandoned-cart orders', () => {
    const { Op } = require('sequelize');
    const { dueAbandonedCartWhere, REMINDER_WINDOW_DAYS } = require('../utils/abandonedCartQuery');

    test('only pending, unreminded orders with a phone, 1 hour to 7 days old, in stores with reminders and a template', () => {
        const now = new Date('2026-12-13T12:00:00Z');
        const w = dueAbandonedCartWhere(now);
        expect(w).toMatchObject({ status: 'pending', abandonedReminderSent: false });
        expect(w.customerPhone[Op.not]).toBeNull();
        expect(w.createdAt[Op.lte]).toEqual(new Date('2026-12-13T11:00:00Z'));
        expect(w.createdAt[Op.gte]).toEqual(new Date('2026-12-06T12:00:00Z'));
        expect(REMINDER_WINDOW_DAYS * 24).toBeGreaterThanOrEqual(72); // longest delay an owner can pick
        const stores = w.storeId[Op.in].literal;
        expect(stores).toMatch(/"abandonedCartConfig"->>'enabled'\) = 'true'/);
        expect(stores).toMatch(/COALESCE\("abandonedCartConfig"->>'templateName', ''\) <> ''/);
    });
});

describe('5.7 public form branding', () => {
    test('the form route no longer looks anyone up by Users.role', () => {
        const src = require('fs').readFileSync(require('path').join(__dirname, '..', 'routes', 'forms.js'), 'utf8');
        expect(src).not.toMatch(/role: 'superadmin'/);
        expect(src).toMatch(/getPlatformSettings\(\)/);
    });
});
