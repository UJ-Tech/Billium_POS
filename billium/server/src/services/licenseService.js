/* 5-day trial and paid subscription entitlements. Stored on the auth user
   record so the auth session and POS license endpoints share one source. */
const crypto = require('crypto');
const os = require('os');

const { ok, fail } = require('../utils/response');

const DAY_MS = 24 * 60 * 60 * 1000;
const TRIAL_DAYS = 5;

const PLANS = {
  'pro-monthly': { key: 'pro-monthly', label: 'Monthly Pro', priceInr: 499, durationDays: 30 },
  'pro-yearly': { key: 'pro-yearly', label: 'Yearly Pro', priceInr: 3999, durationDays: 365 },
  'lifetime-pc': { key: 'lifetime-pc', label: 'One-Time PC License', priceInr: 7999, durationDays: null }
};

function computeLicense(user, nowMs = Date.now()) {
  const createdMs = Date.parse(user && user.createdAt);
  const trialStart = Number.isFinite(createdMs) ? createdMs : nowMs;
  const trialExpiresAt = new Date(trialStart + TRIAL_DAYS * DAY_MS).toISOString();

  // Paid subscription purchased through /api/subscription/subscribe or /api/auth/subscribe.
  const subStatus = user && user.subscriptionStatus;
  const subPlan = user && PLANS[user.subscriptionPlan];
  if (subStatus && subStatus !== 'trial' && subPlan) {
    const startMs = Date.parse((user && user.subscribedAt) || '');
    const expiryMs = subPlan.durationDays
      ? (Number.isFinite(startMs) ? startMs : nowMs) + subPlan.durationDays * DAY_MS
      : null;
    const expired = subStatus === 'expired' || (expiryMs !== null && nowMs >= expiryMs);
    return {
      mode: expired ? 'expired' : 'licensed',
      plan: subPlan.key,
      planLabel: subPlan.label,
      daysRemaining: expiryMs === null ? null : Math.max(0, Math.ceil((expiryMs - nowMs) / DAY_MS)),
      trialExpiresAt,
      subscriptionExpiresAt: expiryMs === null ? null : new Date(expiryMs).toISOString(),
      expired,
      isTrial: false
    };
  }

  const assigned = user && user.license ? user.license : null;

  if (assigned && assigned.plan === 'demo') {
    return {
      mode: 'demo',
      plan: 'demo',
      planLabel: 'Billium Demo',
      daysRemaining: null,
      trialExpiresAt,
      subscriptionExpiresAt: null,
      expired: false,
      isTrial: false
    };
  }

  const plan = assigned && PLANS[assigned.plan] ? PLANS[assigned.plan] : null;
  if (plan) {
    const activatedMs = Date.parse(assigned.activatedAt || (user && user.updatedAt) || '');
    const startMs = Number.isFinite(activatedMs) ? activatedMs : nowMs;
    const expiryMs = plan.durationDays ? startMs + plan.durationDays * DAY_MS : null;
    const expired = expiryMs !== null && nowMs >= expiryMs;
    const daysRemaining =
      expiryMs === null ? null : Math.max(0, Math.ceil((expiryMs - nowMs) / DAY_MS));

    return {
      mode: expired ? 'expired' : 'licensed',
      plan: plan.key,
      planLabel: plan.label,
      daysRemaining,
      trialExpiresAt,
      subscriptionExpiresAt: expiryMs === null ? null : new Date(expiryMs).toISOString(),
      expired,
      isTrial: false
    };
  }

  const trialExpiryMs = Date.parse(trialExpiresAt);
  const expired = nowMs >= trialExpiryMs;
  const daysRemaining = Math.max(0, Math.ceil((trialExpiryMs - nowMs) / DAY_MS));

  return {
    mode: expired ? 'expired' : 'trial',
    plan: 'trial',
    planLabel: `${TRIAL_DAYS}-Day Trial`,
    daysRemaining,
    trialExpiresAt,
    subscriptionExpiresAt: null,
    expired,
    isTrial: true
  };
}

function guestLicense() {
  return {
    mode: 'demo',
    plan: null,
    planLabel: 'Billium Demo',
    daysRemaining: TRIAL_DAYS,
    trialExpiresAt: null,
    subscriptionExpiresAt: null,
    expired: false,
    isTrial: false
  };
}

function createLicenseService({ store }) {
  async function getStatus(user) {
    if (!user) return ok(guestLicense());
    return ok(computeLicense(user));
  }

  async function subscribe(user, payload = {}) {
    if (!user) return fail('AUTH_REQUIRED', 'Sign in to subscribe.', 401);

    const plan = PLANS[payload.plan];
    if (!plan) {
      return fail('INVALID_PLAN', 'Choose a valid subscription plan.', 400);
    }

    const activatedAt = new Date().toISOString();
    const updated = await store.mutate(user.id, (next) => {
      next.license = { plan: plan.key, activatedAt, priceInr: plan.priceInr };
      next.updatedAt = activatedAt;
    });
    if (!updated) return fail('AUTH_REQUIRED', 'Account no longer exists.', 401);

    return ok({ license: computeLicense(updated), plan: plan.key, activatedAt });
  }

  async function switchDemo(user) {
    if (!user) return fail('AUTH_REQUIRED', 'Sign in to switch modes.', 401);
    const activatedAt = new Date().toISOString();
    const updated = await store.mutate(user.id, (next) => {
      next.license = { plan: 'demo', activatedAt };
      next.updatedAt = activatedAt;
    });
    if (!updated) return fail('AUTH_REQUIRED', 'Account no longer exists.', 401);
    return ok({ license: computeLicense(updated) });
  }

  function generateDeviceRequest(user) {
    const fingerprint = crypto
      .createHash('sha256')
      .update(`${os.hostname()}|${os.platform()}|${os.arch()}`)
      .digest('hex')
      .slice(0, 16)
      .toUpperCase();
    return ok({
      fingerprint,
      requestedAt: new Date().toISOString(),
      machine: { hostname: os.hostname(), platform: os.platform(), arch: os.arch() },
      user: user ? { id: user.id, email: user.email } : null
    });
  }

  async function activate() {
    return fail(
      'NOT_IMPLEMENTED',
      'Signed .lic activation files are not supported by the web server. Subscribe to a plan instead.',
      501
    );
  }

  return { getStatus, subscribe, switchDemo, generateDeviceRequest, activate, plans: PLANS };
}

module.exports = { createLicenseService, computeLicense, guestLicense, PLANS, TRIAL_DAYS };
