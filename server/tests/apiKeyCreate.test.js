/**
 * Creating an API key. The stored preview (keyPrefix) must fit its column, STRING(12):
 * a 15-character slice made Postgres reject every insert, so paid accounts got
 * "Server error" (found live on staging). Model and plan rules stubbed; no DB.
 */
const fs = require('fs');
const path = require('path');

jest.mock('../middleware/auth', () => (req, res, next) => { req.user = { id: 'u1' }; next(); });
jest.mock('../middleware/requireCapability', () => () => (req, res, next) => next());
jest.mock('../services/accountPlan', () => ({ getAccountPlan: jest.fn(async () => ({ plan: { allowApiAccess: true }, planStatus: 'Active' })) }));
jest.mock('../models/ApiKey', () => ({ create: jest.fn(async (v) => ({ id: 'k1', ...v })) }));
jest.mock('../models/Webhook', () => ({}));
jest.mock('../models/Plan', () => ({}));
jest.mock('../models/ApiUsageLog', () => ({}));
jest.mock('../utils/planLimits', () => ({}));

const express = require('express');
const request = require('supertest');
const ApiKey = require('../models/ApiKey');

const app = express();
app.use(express.json());
app.use('/api/integrations', require('../routes/integrations'));

test('the key preview fits the keyPrefix column', async () => {
    const modelSrc = fs.readFileSync(path.join(__dirname, '../models/ApiKey.js'), 'utf8');
    const colLen = Number(/keyPrefix:\s*{\s*type:\s*DataTypes\.STRING\((\d+)\)/.exec(modelSrc)[1]);

    const res = await request(app).post('/api/integrations/keys').send({ label: 'test' });
    expect(res.status).toBe(200);
    const saved = ApiKey.create.mock.calls[0][0];
    expect(saved.keyPrefix.length).toBeLessThanOrEqual(colLen);
    expect(saved.keyPrefix.startsWith('sk_live_')).toBe(true);
    expect(res.body.rawKey.startsWith(saved.keyPrefix)).toBe(true);
});
