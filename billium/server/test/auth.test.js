/* End-to-end tests for the Billium auth server using Node's built-in test runner.
   Run with: npm test  (from billium/server) */
process.env.NODE_ENV = 'test';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs/promises');
const os = require('os');
const path = require('path');

const { createApp } = require('../src/app');

const DAY_MS = 24 * 60 * 60 * 1000;

async function listen(app) {
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve, reject) => {
    server.once('listening', resolve);
    server.once('error', reject);
  });
  return { server, base: `http://127.0.0.1:${server.address().port}` };
}

function makeClient(base) {
  return async function api(pathname, options = {}) {
    const headers = { 'Content-Type': 'application/json' };
    if (options.token) headers.Authorization = `Bearer ${options.token}`;
    const res = await fetch(base + pathname, {
      method: options.method || (options.body ? 'POST' : 'GET'),
      headers,
      body: options.body ? JSON.stringify(options.body) : undefined
    });
    const json = await res.json();
    return { status: res.status, json };
  };
}

test('Billium auth server end-to-end', async (t) => {
  const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'billium-auth-'));
  const { app } = await createApp({
    config: {
      dataDir,
      publicBaseUrl: 'http://localhost:4310',
      jwt: { secret: 'test-secret-please-change-0123456789abcdef', tokenTtlDays: 7 },
      reset: { tokenTtlDays: 7, exposeToken: true },
      email: { strictProvider: false }
    },
    rateLimit: false
  });

  const { server, base } = await listen(app);
  const api = makeClient(base);

  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await fs.rm(dataDir, { recursive: true, force: true });
  });

  await t.test('health endpoint reports 7-day token policy', async () => {
    const { status, json } = await api('/api/health');
    assert.equal(status, 200);
    assert.equal(json.ok, true);
    assert.equal(json.data.tokenTtlDays, 7);
    assert.equal(json.data.resetTokenTtlDays, 7);
  });

  await t.test('mail-provider regex matching', async () => {
    const gmail = await api('/api/auth/validate-email', { body: { email: 'Aarav@Gmail.com' } });
    assert.equal(gmail.status, 200);
    assert.equal(gmail.json.data.valid, true);
    assert.equal(gmail.json.data.normalized, 'aarav@gmail.com');
    assert.equal(gmail.json.data.provider.id, 'gmail');
    assert.equal(gmail.json.data.provider.known, true);

    const yahoo = await api('/api/auth/validate-email', { body: { email: 'owner@yahoo.co.in' } });
    assert.equal(yahoo.json.data.provider.id, 'yahoo');

    const custom = await api('/api/auth/validate-email', { body: { email: 'dev@example.com' } });
    assert.equal(custom.json.data.valid, true);
    assert.equal(custom.json.data.provider.known, false);
    assert.equal(custom.json.data.provider.id, 'other');
    assert.equal(custom.json.data.accepted, true);

    const invalid = await api('/api/auth/validate-email', { body: { email: 'not-an-email' } });
    assert.equal(invalid.json.data.valid, false);
    assert.equal(typeof invalid.json.data.error, 'string');

    const providers = await api('/api/auth/providers');
    assert.equal(providers.status, 200);
    const gmailProvider = providers.json.data.providers.find((p) => p.id === 'gmail');
    assert.ok(gmailProvider);
    assert.match(gmailProvider.regex, /gmail/);
  });

  let token;

  await t.test('register creates a user with timestamps and a 7-day JWT', async () => {
    const { status, json } = await api('/api/auth/register', {
      body: { name: 'Aarav Sharma', email: 'aarav@gmail.com', password: 'Billium123' }
    });

    assert.equal(status, 201);
    assert.equal(json.ok, true);
    assert.ok(json.data.token);
    assert.equal(json.data.tokenType, 'Bearer');
    assert.equal(json.data.user.email, 'aarav@gmail.com');
    assert.equal(json.data.user.emailProvider.id, 'gmail');
    assert.equal(json.data.user.emailProvider.known, true);

    const createdAt = Date.parse(json.data.user.createdAt);
    assert.ok(Number.isFinite(createdAt), 'user.createdAt is an ISO timestamp');

    const issuedAt = Date.parse(json.data.issuedAt);
    const expiresAt = Date.parse(json.data.expiresAt);
    const lifespan = expiresAt - issuedAt;
    assert.ok(Math.abs(lifespan - 7 * DAY_MS) < 5000, 'token lives ~7 days');

    token = json.data.token;
  });

  await t.test('duplicate registration and weak passwords are rejected', async () => {
    const duplicate = await api('/api/auth/register', {
      body: { name: 'Aarav Again', email: 'aarav@gmail.com', password: 'Billium123' }
    });
    assert.equal(duplicate.status, 409);
    assert.equal(duplicate.json.error.code, 'USER_EXISTS');

    const weak = await api('/api/auth/register', {
      body: { name: 'No Numbers', email: 'weak@gmail.com', password: 'onlyletters' }
    });
    assert.equal(weak.status, 400);
    assert.equal(weak.json.error.code, 'WEAK_PASSWORD');
  });

  await t.test('login returns a token; bad credentials do not', async () => {
    const bad = await api('/api/auth/login', {
      body: { email: 'aarav@gmail.com', password: 'wrong-password' }
    });
    assert.equal(bad.status, 401);
    assert.equal(bad.json.error.code, 'INVALID_CREDENTIALS');

    const good = await api('/api/auth/login', {
      body: { email: 'aarav@gmail.com', password: 'Billium123' }
    });
    assert.equal(good.status, 200);
    assert.ok(good.json.data.token);
    token = good.json.data.token;
  });

  await t.test('protected session endpoint requires a valid Bearer token', async () => {
    const missing = await api('/api/auth/session');
    assert.equal(missing.status, 401);
    assert.equal(missing.json.error.code, 'UNAUTHENTICATED');

    const valid = await api('/api/auth/session', { token });
    assert.equal(valid.status, 200);
    assert.equal(valid.json.data.authenticated, true);
    assert.equal(valid.json.data.user.email, 'aarav@gmail.com');
  });

  let resetToken;

  await t.test('forgot-password issues a reset token with createdAt and a 7-day expiry', async () => {
    const unknown = await api('/api/auth/forgot-password', {
      body: { email: 'nobody@gmail.com' }
    });
    assert.equal(unknown.status, 200);
    assert.equal(unknown.json.data.resetToken, undefined);

    const { status, json } = await api('/api/auth/forgot-password', {
      body: { email: 'aarav@gmail.com' }
    });
    assert.equal(status, 200);
    assert.equal(json.ok, true);
    assert.match(json.data.resetToken, /^[a-f0-9]{64}$/);

    const createdAt = Date.parse(json.data.createdAt);
    const expiresAt = Date.parse(json.data.expiresAt);
    assert.ok(Number.isFinite(createdAt));
    assert.ok(Math.abs(expiresAt - createdAt - 7 * DAY_MS) < 5000);
    assert.match(json.data.resetUrl, /resetToken=/);

    resetToken = json.data.resetToken;
  });

  await t.test('reset-password changes the password and revokes old JWTs', async () => {
    const reset = await api('/api/auth/reset-password', {
      body: { token: resetToken, password: 'NewBillium456' }
    });
    assert.equal(reset.status, 200);
    assert.equal(reset.json.ok, true);

    const oldLogin = await api('/api/auth/login', {
      body: { email: 'aarav@gmail.com', password: 'Billium123' }
    });
    assert.equal(oldLogin.status, 401);

    const newLogin = await api('/api/auth/login', {
      body: { email: 'aarav@gmail.com', password: 'NewBillium456' }
    });
    assert.equal(newLogin.status, 200);

    const revoked = await api('/api/auth/session', { token });
    assert.equal(revoked.status, 401);
    assert.equal(revoked.json.error.code, 'TOKEN_REVOKED');

    const reuse = await api('/api/auth/reset-password', {
      body: { token: resetToken, password: 'AnotherPass789' }
    });
    assert.equal(reuse.status, 400);
    assert.equal(reuse.json.error.code, 'INVALID_RESET_TOKEN');
  });

  await t.test('signup sets 5-day trial and subscription plans compute exact timestamps', async () => {
    const su = await api('/api/auth/signup', {
      body: { name: 'Meera Patel', email: 'meera@gmail.com', password: 'Billium789' }
    });
    assert.equal(su.status, 201);
    assert.equal(su.json.data.subscription.status, 'trial');
    assert.equal(su.json.data.subscription.plan, 'trial-5-day');
    assert.equal(su.json.data.subscription.daysRemaining, 5);

    const userToken = su.json.data.token;

    const plansRes = await api('/api/subscription/plans');
    assert.equal(plansRes.status, 200);
    assert.ok(plansRes.json.data.plans.some((p) => p.id === 'pro-monthly'));

    const subMonthly = await api('/api/subscription/subscribe', {
      token: userToken,
      body: { plan: 'pro-monthly' }
    });
    assert.equal(subMonthly.status, 200);
    assert.equal(subMonthly.json.data.subscription.status, 'active');
    assert.equal(subMonthly.json.data.subscription.plan, 'pro-monthly');
    assert.equal(subMonthly.json.data.subscription.daysRemaining, 30);

    const startedMs = Date.parse(subMonthly.json.data.subscription.startedAt);
    const expiresMs = Date.parse(subMonthly.json.data.subscription.expiresAt);
    assert.ok(Math.abs(expiresMs - startedMs - 30 * DAY_MS) < 5000);

    const statusRes = await api('/api/subscription/status', { token: userToken });
    assert.equal(statusRes.status, 200);
    assert.equal(statusRes.json.data.subscription.plan, 'pro-monthly');
    assert.ok(statusRes.json.data.history.length >= 2);
  });

  await t.test('serves billium_app frontend screens under /app', async () => {
    const res = await fetch(base + '/app/auth/code.html');
    const html = await res.text();
    assert.equal(res.status, 200);
    assert.ok(html.includes('../api-bridge.js'));
    assert.ok(html.includes('../app-nav.js'));
  });

  await t.test('session survives restart via persistent jwt-secret.key and renews 7-day inactivity TTL', async () => {
    const { resolveJwtSecret } = require('../src/config');
    const prevEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'development';
    const restartDir = await fs.mkdtemp(path.join(os.tmpdir(), 'billium-restart-'));
    try {
      const secretRun1 = resolveJwtSecret(restartDir);
      const secretRun2 = resolveJwtSecret(restartDir);
      assert.equal(secretRun1, secretRun2, 'persistent jwt-secret.key reused across restarts');

      const app1 = await createApp({ config: { dataDir: restartDir, useMongo: false }, rateLimit: false });
      const srv1 = await listen(app1.app);
      const client1 = makeClient(srv1.base);

      const su = await client1('/api/auth/signup', {
        body: { name: 'Restart User', email: 'restart@gmail.com', password: 'Billium123' }
      });
      assert.equal(su.status, 201);
      const savedToken = su.json.data.token;
      await new Promise((resolve) => srv1.server.close(resolve));

      // Simulate restarting the server with the same dataDir (reading the persisted key)
      const app2 = await createApp({ config: { dataDir: restartDir, useMongo: false }, rateLimit: false });
      const srv2 = await listen(app2.app);
      const client2 = makeClient(srv2.base);

      const resumed = await client2('/api/auth/session', { token: savedToken });
      assert.equal(resumed.status, 200);
      assert.equal(resumed.json.data.authenticated, true);
      assert.equal(resumed.json.data.user.email, 'restart@gmail.com');
      assert.ok(resumed.json.data.token, 'sliding session renewal returns fresh JWT');
      const expMs = Date.parse(resumed.json.data.expiresAt);
      const issuedMs = Date.parse(resumed.json.data.issuedAt);
      assert.ok(Math.abs(expMs - issuedMs - 7 * DAY_MS) < 5000, 'renewed token has 7-day TTL');

      await new Promise((resolve) => srv2.server.close(resolve));
    } finally {
      process.env.NODE_ENV = prevEnv;
      await fs.rm(restartDir, { recursive: true, force: true });
    }
  });
});
