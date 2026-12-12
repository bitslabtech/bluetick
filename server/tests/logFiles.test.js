/**
 * Superadmin log viewer (utils/logFiles, /api/system/logs/*). Uses a temp LOG_DIR; no DB.
 * Covers: listing order, level and text filters, the line cap, refusing names outside the
 * allowed log files (path traversal), and non-admins being refused.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');

let mockUser = { id: 'u1', isAdmin: true };
jest.mock('../middleware/auth', () => (req, res, next) => { req.user = mockUser; next(); });
jest.mock('../middleware/admin', () => (req, res, next) => (req.user && req.user.isAdmin ? next() : res.status(403).json({ error: 'Access denied' })));
jest.mock('../config/database', () => ({ sequelize: { authenticate: jest.fn() } }));
jest.mock('../models/SystemConfig', () => ({}));
jest.mock('../models/Message', () => ({}));
jest.mock('../utils/logger', () => jest.fn());

const express = require('express');
const request = require('supertest');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'logs-'));
process.env.LOG_DIR = dir;
const logFiles = require('../utils/logFiles');

const write = (name, text) => fs.writeFileSync(path.join(dir, name), text);
write('server.log', '[2026-12-13 10:00:00] [INFO] live line\n');
write('server-2026-12-12.log', [
    '[2026-12-12 09:00:00] [INFO] started on port 5000',
    '[2026-12-12 09:01:00] [WARN] slow query 919876543210',
    '[2026-12-12 09:02:00] [ERROR] Meta send failed',
    '    at stack line one',
    '[2026-12-12 09:03:00] [INFO] done',
    '',
].join('\n'));
write('server-2026-12-11.log', '[2026-12-11 09:00:00] [INFO] older\n');
write('crash.log', '2026-12-10T00:00:00Z boom\n');
write('secret.txt', 'nope');
fs.writeFileSync(path.join(os.tmpdir(), 'outside.log'), 'outside');

afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

describe('logFiles', () => {
    test('lists only log files: live first, then days newest first, then crash', () => {
        expect(logFiles.listLogFiles().map((f) => f.name)).toEqual([
            'server.log', 'server-2026-12-12.log', 'server-2026-12-11.log', 'crash.log',
        ]);
    });
    test('errors only keeps the error and its stack lines', () => {
        const out = logFiles.readLogFile('server-2026-12-12.log', { level: 'error' });
        expect(out.lines).toEqual(['[2026-12-12 09:02:00] [ERROR] Meta send failed', '    at stack line one']);
        expect(out.totalLines).toBe(5);
    });
    test('warnings + errors, and text search', () => {
        expect(logFiles.readLogFile('server-2026-12-12.log', { level: 'warn' }).lines).toHaveLength(3);
        expect(logFiles.readLogFile('server-2026-12-12.log', { q: '98765' }).lines).toEqual(['[2026-12-12 09:01:00] [WARN] slow query 919876543210']);
    });
    test('returns only the last N lines and says so', () => {
        const out = logFiles.readLogFile('server-2026-12-12.log', { lines: 2 });
        expect(out.lines).toEqual(['    at stack line one', '[2026-12-12 09:03:00] [INFO] done']);
        expect(out.truncated).toBe(true);
    });
    test('refuses names that are not log files', () => {
        for (const bad of ['secret.txt', '../outside.log', '..%2Foutside.log', '/etc/passwd', 'server-2026-12-12.log/..', '', undefined]) {
            expect(logFiles.readLogFile(bad)).toBeNull();
            expect(logFiles.resolveLogFile(bad)).toBeNull();
        }
    });
});

describe('/api/system/logs routes', () => {
    const app = express();
    app.use('/api/system', require('../routes/system'));

    beforeEach(() => { mockUser = { id: 'u1', isAdmin: true }; });

    test('admin can list, read and download', async () => {
        const list = await request(app).get('/api/system/logs/files');
        expect(list.status).toBe(200);
        expect(list.body.files).toHaveLength(4);

        const read = await request(app).get('/api/system/logs/file').query({ name: 'server-2026-12-12.log', level: 'error' });
        expect(read.status).toBe(200);
        expect(read.body.matchedLines).toBe(2);

        const dl = await request(app).get('/api/system/logs/download').query({ name: 'crash.log' });
        expect(dl.status).toBe(200);
        expect(dl.text).toContain('boom');
    });
    test('bad names are refused', async () => {
        expect((await request(app).get('/api/system/logs/file').query({ name: '../outside.log' })).status).toBe(400);
        expect((await request(app).get('/api/system/logs/download').query({ name: 'secret.txt' })).status).toBe(404);
        expect((await request(app).get('/api/system/logs/file').query({ name: 'server-2020-01-01.log' })).status).toBe(404);
    });
    test('non-admins are refused', async () => {
        mockUser = { id: 'u2', isAdmin: false };
        for (const url of ['/api/system/logs/files', '/api/system/logs/file?name=server.log', '/api/system/logs/download?name=server.log']) {
            expect((await request(app).get(url)).status).toBe(403);
        }
    });
});
