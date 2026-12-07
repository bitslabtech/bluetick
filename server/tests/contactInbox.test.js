// #48: the superadmin inquiries list is paged and filtered by the server
const express = require('express');
const request = require('supertest');
const { Op } = require('sequelize');

jest.mock('../models/ContactMessage', () => ({ findAll: jest.fn() }));
jest.mock('../models/AdminNotification', () => ({}));
jest.mock('../services/systemMessenger', () => ({ sendAdminAlert: jest.fn() }));
jest.mock('../middleware/auth', () => (req, res, next) => next());
jest.mock('../middleware/admin', () => (req, res, next) => next());
jest.mock('../middleware/turnstile', () => (req, res, next) => next());

const ContactMessage = require('../models/ContactMessage');
const app = express();
app.use('/api/contact', require('../routes/contact'));

const rows = n => Array.from({ length: n }, (_, i) => ({ id: i }));

beforeEach(() => ContactMessage.findAll.mockReset());

test('returns one page and says when older messages exist', async () => {
    ContactMessage.findAll.mockResolvedValue(rows(101));
    const res = await request(app).get('/api/contact');
    expect(res.body).toHaveLength(100);
    expect(res.headers['x-has-more']).toBe('true');
    expect(ContactMessage.findAll.mock.calls[0][0].limit).toBe(101);
});

test('search, status and cursor reach the query; wildcards are literal', async () => {
    ContactMessage.findAll.mockResolvedValue(rows(2));
    const res = await request(app).get('/api/contact')
        .query({ q: '50%_', status: 'unread', before: '2026-01-02T00:00:00.000Z' });
    expect(res.headers['x-has-more']).toBe('false');
    const { where } = ContactMessage.findAll.mock.calls[0][0];
    expect(where.status).toBe('unread');
    expect(where.createdAt[Op.lt]).toEqual(new Date('2026-01-02T00:00:00.000Z'));
    expect(where[Op.or][0].name[Op.iLike]).toBe('%50\\%\\_%');
});

test('junk filters are ignored', async () => {
    ContactMessage.findAll.mockResolvedValue([]);
    await request(app).get('/api/contact').query({ status: 'x', before: 'nope' });
    expect(ContactMessage.findAll.mock.calls[0][0].where).toEqual({});
});
