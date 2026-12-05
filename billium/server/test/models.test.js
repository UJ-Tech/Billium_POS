/* Unit tests for MongoDB Mongoose schemas: Signup, Login, and Subscription */
process.env.NODE_ENV = 'test';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');

const {
  Signup,
  Login,
  Subscription,
  DAY_MS,
  DEFAULT_TRIAL_DAYS,
  computeSubscriptionTimestamps
} = require('../src/models');

test('Signup, Login, and Subscription Mongoose schemas validate cleanly', async () => {
  const now = new Date();
  const trialExpiresAt = new Date(now.getTime() + DEFAULT_TRIAL_DAYS * DAY_MS);

  const signupDoc = new Signup({
    id: crypto.randomUUID(),
    name: 'Aarav Sharma',
    email: 'Aarav@Gmail.com',
    role: 'manager',
    passwordHash: 'hashed-pw',
    signupAt: now,
    trialStartAt: now,
    trialExpiresAt
  });
  await signupDoc.validate();
  assert.equal(signupDoc.email, 'aarav@gmail.com');
  assert.equal(signupDoc.subscriptionStatus, 'trial');
  assert.equal(signupDoc.subscriptionPlan, 'trial-5-day');

  const loginDoc = new Login({
    userId: signupDoc.id,
    email: signupDoc.email,
    emailProvider: 'gmail',
    status: 'success',
    ip: '127.0.0.1',
    tokenIssuedAt: now,
    tokenExpiresAt: new Date(now.getTime() + 7 * DAY_MS),
    loggedInAt: now
  });
  await loginDoc.validate();
  assert.equal(loginDoc.status, 'success');

  const monthly = computeSubscriptionTimestamps('pro-monthly', now);
  assert.equal(monthly.expiresAt.getTime() - monthly.startedAt.getTime(), 30 * DAY_MS);

  const quarterly = computeSubscriptionTimestamps('pro-quarterly', now);
  assert.equal(quarterly.expiresAt.getTime() - quarterly.startedAt.getTime(), 90 * DAY_MS);

  const yearly = computeSubscriptionTimestamps('pro-yearly', now);
  assert.equal(yearly.expiresAt.getTime() - yearly.startedAt.getTime(), 365 * DAY_MS);

  const lifetime = computeSubscriptionTimestamps('lifetime-pc', now);
  assert.equal(lifetime.expiresAt, null);

  const subDoc = new Subscription({
    userId: signupDoc.id,
    email: signupDoc.email,
    plan: 'pro-yearly',
    planLabel: yearly.plan.label,
    priceInr: yearly.plan.priceInr,
    durationDays: yearly.plan.durationDays,
    startedAt: yearly.startedAt,
    expiresAt: yearly.expiresAt,
    status: 'active'
  });
  await subDoc.validate();
  assert.equal(subDoc.durationDays, 365);
});
