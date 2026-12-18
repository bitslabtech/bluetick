// Contacts list: "select all" covers every matching contact (not only the page shown), the page size
// is picked by the user (capped), and a page past the end returns the last page instead of nothing.
const express = require('express');
const request = require('supertest');
const { Op } = require('sequelize');

jest.mock('../models/Contact', () => ({
    findAndCountAll: jest.fn(), findAll: jest.fn(), destroy: jest.fn(),
    getTableName: () => 'Contacts', name: 'Contact',
}));
jest.mock('../config/database', () => ({ sequelize: { query: jest.fn() } }));
jest.mock('../services/labelLinks', () => ({
    withLabels: jest.fn(async (_k, rows) => rows),
    hasLabelWhere: jest.fn((_k, label) => ({ labelLookup: label })),
    setLabels: jest.fn(), addContactLabelsByPhone: jest.fn(),
}));
jest.mock('../utils/contactTags', () => ({ countTags: jest.fn() }));
jest.mock('../middleware/auth', () => (req, res, next) => { req.user = { id: 7 }; next(); });
jest.mock('../utils/logger', () => jest.fn());
jest.mock('../utils/planLimits', () => ({ getUserPlanLimits: jest.fn(), checkLimit: jest.fn(), getContactCount: jest.fn() }));
jest.mock('../utils/privacy', () => ({ applyPrivacyMask: rows => rows }));
jest.mock('../models/SystemConfig', () => ({}));
jest.mock('../models/Group', () => ({}));

jest.spyOn(global, 'setInterval').mockImplementation(() => 0);

const Contact = require('../models/Contact');
const { sequelize } = require('../config/database');
const app = express();
app.use(express.json());
app.use('/api/contacts', require('../routes/contacts'));

beforeEach(() => {
    jest.clearAllMocks();
    sequelize.query.mockResolvedValue([[{ total: 0, notOnWhatsApp: 0, optedOut: 0 }]]);
});

test('page size comes from the request and is capped at 500', async () => {
    Contact.findAndCountAll.mockResolvedValue({ count: 0, rows: [] });
    await request(app).get('/api/contacts').query({ limit: 100, page: 2 });
    expect(Contact.findAndCountAll.mock.calls[0][0]).toMatchObject({ limit: 100, offset: 100 });
    await request(app).get('/api/contacts').query({ limit: 100000 });
    expect(Contact.findAndCountAll.mock.calls[1][0].limit).toBe(500);
});

test('a page past the end (its contacts were just deleted) returns the last page', async () => {
    Contact.findAndCountAll.mockResolvedValue({ count: 60, rows: [] });
    Contact.findAll.mockResolvedValue([{ id: 'a' }]);
    const res = await request(app).get('/api/contacts').query({ page: 4, limit: 25 });
    expect(res.body.currentPage).toBe(3);
    expect(Contact.findAll.mock.calls[0][0]).toMatchObject({ limit: 25, offset: 50 });
    expect(res.body.contacts).toEqual([{ id: 'a' }]);

    Contact.findAndCountAll.mockResolvedValue({ count: 30, rows: [] });
    const res2 = await request(app).get('/api/contacts').query({ page: 5, limit: 25 });
    expect(res2.body.currentPage).toBe(2);
});

test('bulk delete of listed ids stays limited to the owner', async () => {
    Contact.destroy.mockResolvedValue(2);
    const res = await request(app).post('/api/contacts/bulk-delete').send({ ids: ['a', 'b'] });
    expect(res.body.deleted).toBe(2);
    expect(Contact.destroy).toHaveBeenCalledWith({ where: { id: ['a', 'b'], userId: 7 } });
});

test('bulk delete "all" uses the list filters, not a page of ids', async () => {
    Contact.destroy.mockResolvedValue(1234);
    await request(app).post('/api/contacts/bulk-delete')
        .send({ all: true, filters: { search: 'ra', status: 'New', group: 'VIP', label: 'L1' } });
    const { where } = Contact.destroy.mock.calls[0][0];
    expect(where.userId).toBe(7);
    expect(where.status).toBe('New');
    expect(where.tags).toEqual({ [Op.contains]: ['VIP'] });
    expect(where[Op.or]).toHaveLength(3);
    expect(where[Op.and]).toEqual([{ labelLookup: 'L1' }]);
});

test('bulk delete "all" with no filters deletes every contact of the owner only', async () => {
    Contact.destroy.mockResolvedValue(5);
    await request(app).post('/api/contacts/bulk-delete').send({ all: true, filters: { status: 'All', group: 'All', label: 'All' } });
    expect(Contact.destroy).toHaveBeenCalledWith({ where: { userId: 7 } });
});

test('bulk delete with nothing selected is refused', async () => {
    const res = await request(app).post('/api/contacts/bulk-delete').send({ ids: [] });
    expect(res.status).toBe(400);
    expect(Contact.destroy).not.toHaveBeenCalled();
});

test('bulk tag "all" tags every matching contact', async () => {
    Contact.findAll.mockResolvedValue([{ id: 'a' }, { id: 'b' }, { id: 'c' }]);
    sequelize.query.mockResolvedValue([[], 0]);
    const res = await request(app).post('/api/contacts/bulk-tag').send({ all: true, filters: {}, tag: 'VIP' });
    expect(res.body.count).toBe(3);
    expect(Contact.findAll.mock.calls[0][0].where).toEqual({ userId: 7 });
    expect(sequelize.query.mock.calls[0][1].replacements).toMatchObject({ ids: ['a', 'b', 'c'], userId: 7, tag: 'VIP' });
});
