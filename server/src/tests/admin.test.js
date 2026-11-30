// Admin route tests: the weekly summary must work without the AI.
const request = require('supertest');
const app = require('../app');
const { pool } = require('../config/db');
const { cleanupTestData, closePool } = require('./helpers/db');

const SUFFIX = Date.now();
const EMAIL = `jest_test_admin_${SUFFIX}@test.com`;
const PASSWORD = 'testpass123';

let token;

beforeAll(async () => {
  await request(app).post('/api/auth/register').send({
    name: 'Admin Test User',
    email: EMAIL,
    password: PASSWORD,
  });
  // The role is embedded in the token, so promote the account before logging in.
  await pool.query("update users set role = 'admin' where email = $1", [EMAIL]);
  const login = await request(app).post('/api/auth/login').send({
    email: EMAIL,
    password: PASSWORD,
  });
  token = login.body.token;
});

afterAll(async () => {
  await cleanupTestData();
  await closePool();
});

describe('GET /api/admin/weekly-summary', () => {
  it('returns a rule-based summary when the AI is unavailable', async () => {
    const res = await request(app)
      .get('/api/admin/weekly-summary')
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(typeof res.body.summary).toBe('string');
    expect(res.body.summary.length).toBeGreaterThan(20);
    expect(res.body.source).toBe('rules');
  });

  it('returns 401 without a token', async () => {
    const res = await request(app).get('/api/admin/weekly-summary');
    expect(res.status).toBe(401);
  });
});
