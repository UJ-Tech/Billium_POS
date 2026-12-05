/* Authentication & Subscription business logic backed by MongoDB (Signup, Login, Subscription models)
   with seamless JSON fallback when local MongoDB is not running. */
const crypto = require('crypto');

const { ok, fail } = require('../utils/response');
const { validateEmail, normalizeEmail, detectMailProvider, listProviders } = require('../utils/email');
const { validatePassword, hashPassword, verifyPassword } = require('../utils/password');
const { signAccessToken, isoFromNow, DAY_MS } = require('../utils/jwt');
const { computeLicense } = require('./licenseService');
const { SUBSCRIPTION_PLANS, computeSubscriptionTimestamps } = require('../models');
const { createRazorpayService } = require('./razorpayService');

const sha256 = (value) => crypto.createHash('sha256').update(String(value)).digest('hex');

function evaluateSubscription(user) {
  const now = Date.now();
  const status = user && user.subscriptionStatus ? user.subscriptionStatus : 'trial';
  const planId = (user && user.subscriptionPlan) || 'trial-5-day';
  const planMeta = SUBSCRIPTION_PLANS[planId] || SUBSCRIPTION_PLANS['trial-5-day'];

  if (status === 'active') {
    const expMs = user.subscriptionExpiresAt ? Date.parse(user.subscriptionExpiresAt) : null;
    const isLifetime = planId === 'lifetime-pc' || expMs === null;
    if (!isLifetime && (!Number.isFinite(expMs) || expMs <= now)) {
      return {
        status: 'expired',
        plan: planId,
        planLabel: planMeta.label,
        expired: true,
        daysRemaining: 0,
        startedAt: user.subscribedAt || null,
        expiresAt: user.subscriptionExpiresAt || null
      };
    }
    return {
      status: 'active',
      plan: planId,
      planLabel: planMeta.label,
      expired: false,
      daysRemaining: isLifetime ? null : Math.ceil((expMs - now) / DAY_MS),
      startedAt: user.subscribedAt || null,
      expiresAt: user.subscriptionExpiresAt || null
    };
  }

  const trialStart = user && user.trialStartAt ? user.trialStartAt : user && user.createdAt;
  const trialExpMs = user && user.trialExpiresAt ? Date.parse(user.trialExpiresAt) : null;
  const remainingMs = Number.isFinite(trialExpMs) ? Math.max(0, trialExpMs - now) : 0;
  const expired = Number.isFinite(trialExpMs) ? remainingMs <= 0 : status === 'expired';

  return {
    status: expired ? 'expired' : 'trial',
    plan: 'trial-5-day',
    planLabel: SUBSCRIPTION_PLANS['trial-5-day'].label,
    expired,
    daysRemaining: expired ? 0 : Math.ceil(remainingMs / DAY_MS),
    startedAt: trialStart || null,
    expiresAt: user && user.trialExpiresAt ? user.trialExpiresAt : null
  };
}

function sanitizeUser(user) {
  if (!user) return null;
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role || 'cashier',
    emailProvider: user.emailProvider || null,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
    lastLoginAt: user.lastLoginAt || null,
    passwordChangedAt: user.passwordChangedAt || null,
    trialStartAt: user.trialStartAt || null,
    trialExpiresAt: user.trialExpiresAt || null,
    subscriptionStatus: user.subscriptionStatus || 'trial',
    subscriptionPlan: user.subscriptionPlan || 'trial-5-day',
    subscribedAt: user.subscribedAt || null,
    subscriptionExpiresAt: user.subscriptionExpiresAt || null
  };
}

/* Session payload consumed by the POS frontend: JWT plus the license shape
   (trial/subscription entitlement) and the raw subscription summary. */
function buildSession(user, jwtConfig) {
  const session = signAccessToken(user, jwtConfig);
  const license = computeLicense(user);
  return {
    ...session,
    user: sanitizeUser(user),
    createdAt: user.createdAt,
    license,
    expired: license.expired,
    subscription: evaluateSubscription(user)
  };
}

function validateDisplayName(name) {
  const value = String(name == null ? '' : name).trim();
  if (!value) return 'Name is required.';
  if (value.length < 2) return 'Name must be at least 2 characters.';
  if (value.length > 80) return 'Name must be 80 characters or fewer.';
  return null;
}

function createAuthService({ store, config, mailer, razorpay, onSessionChange }) {
  const gateway = razorpay || createRazorpayService({ config });
  async function register({ name, email, password, role = 'cashier' } = {}) {
function createAuthService({ store, config, mailer }) {
  async function register({ name, email, password, role: requestedRole } = {}) {
    const nameError = validateDisplayName(name);
    if (nameError) return fail('VALIDATION_ERROR', nameError);

    const emailCheck = validateEmail(email);
    if (!emailCheck.valid) return fail('INVALID_EMAIL', emailCheck.error);

    if (config.email.strictProvider && !emailCheck.provider.known) {
      return fail(
        'UNSUPPORTED_MAIL_PROVIDER',
        `Use a supported email provider: ${listProviders().map((p) => p.label).join(', ')}.`
      );
    }

    const passwordError = validatePassword(password);
    if (passwordError) return fail('WEAK_PASSWORD', passwordError);

    if (await store.findByEmail(emailCheck.normalized)) {
      return fail('USER_EXISTS', 'An account with this email already exists. Please log in.');
    }

    const allowedRoles = ['cashier', 'manager', 'kitchen'];
    const requested = String(requestedRole || '').trim().toLowerCase();
    const role = allowedRoles.includes(requested) ? requested : 'cashier';

    const nowIso = new Date().toISOString();
    const trialDays = Number(config.trialDays || 5);
    const trialExpiresIso = isoFromNow(trialDays);

    const user = {
      id: crypto.randomUUID(),
      name: String(name).trim(),
      email: emailCheck.normalized,
      role,
      emailProvider: {
        id: emailCheck.provider.id,
        label: emailCheck.provider.label,
        domain: emailCheck.provider.domain,
        known: emailCheck.provider.known
      },
      passwordHash: await hashPassword(password),
      tokenVersion: 0,
      activeSessionId: crypto.randomUUID(),
      signupAt: nowIso,
      createdAt: nowIso,
      updatedAt: nowIso,
      lastLoginAt: nowIso,
      passwordChangedAt: null,
      reset: null,
      trialStartAt: nowIso,
      trialExpiresAt: trialExpiresIso,
      subscriptionStatus: 'trial',
      subscriptionPlan: 'trial-5-day',
      subscribedAt: null,
      subscriptionExpiresAt: null
    };

    try {
      await store.create(user);
      if (typeof store.createSubscriptionRecord === 'function') {
        await store.createSubscriptionRecord({
          userId: user.id,
          email: user.email,
          plan: 'trial-5-day',
          planLabel: SUBSCRIPTION_PLANS['trial-5-day'].label,
          priceInr: 0,
          durationDays: trialDays,
          startedAt: new Date(nowIso),
          expiresAt: new Date(trialExpiresIso),
          status: 'trial'
        });
      }
    } catch (err) {
      if (err.code === 'USER_EXISTS') return fail('USER_EXISTS', err.message);
      throw err;
    }

    return ok(buildSession(user, config.jwt));
  }

  async function login({ email, password } = {}, meta = {}) {
    const normalized = normalizeEmail(email);
    if (!normalized || !password) {
      return fail('INVALID_CREDENTIALS', 'Email and password are required.');
    }

    const user = await store.findByEmail(normalized);
    const passwordOk = user ? await verifyPassword(password, user.passwordHash) : false;
    if (!user || !passwordOk) {
      if (typeof store.recordLogin === 'function') {
        await store.recordLogin({
          userId: user ? user.id : null,
          email: normalized,
          emailProvider: user && user.emailProvider ? user.emailProvider.id : 'other',
          status: 'failed',
          reason: 'INVALID_CREDENTIALS',
          ip: meta.ip || null,
          userAgent: meta.userAgent || null,
          loggedInAt: new Date()
        });
      }
      return fail('INVALID_CREDENTIALS', 'Invalid email or password.');
    }

    const nextSessionId = crypto.randomUUID();
    const updated = await store.mutate(user.id, (next) => {
      next.lastLoginAt = new Date().toISOString();
      next.updatedAt = next.lastLoginAt;
      next.activeSessionId = nextSessionId;
      const subEval = evaluateSubscription(next);
      if (subEval.expired && next.subscriptionStatus !== 'expired') {
        next.subscriptionStatus = 'expired';
      }
    });

    if (typeof onSessionChange === 'function') {
      onSessionChange({
        userId: updated.id,
        activeSessionId: nextSessionId,
        reason: 'SESSION_SUPERSEDED'
      });
    }

    const session = buildSession(updated, config.jwt);

    if (typeof store.recordLogin === 'function') {
      await store.recordLogin({
        userId: updated.id,
        email: updated.email,
        emailProvider: updated.emailProvider ? updated.emailProvider.id : 'other',
        status: 'success',
        reason: null,
        ip: meta.ip || null,
        userAgent: meta.userAgent || null,
        tokenIssuedAt: new Date(session.issuedAt),
        tokenExpiresAt: new Date(session.expiresAt),
        loggedInAt: new Date()
      });
    }

    return ok(session);
  }

  async function getSession(user) {
    if (!user) return fail('UNAUTHENTICATED', 'Authentication required.');
    // Sliding 7-day inactivity renewal: issue a fresh 7-day JWT keeping same activeSessionId
    const session = buildSession(user, config.jwt);
    return ok({
      authenticated: true,
      ...session
    });
  }

  async function checkSession(user) {
    if (!user) return fail('UNAUTHENTICATED', 'Authentication required.');
    return ok({
      authenticated: true,
      sid: user.activeSessionId || null
    });
  }

  async function subscribe(user, { plan: planId = 'pro-quarterly' } = {}) {
    if (!user) return fail('UNAUTHENTICATED', 'Authentication required.');
    const planMeta = SUBSCRIPTION_PLANS[planId];
    if (!planMeta || planId === 'trial-5-day') {
      return fail('INVALID_PLAN', 'Choose a valid paid subscription plan: pro-quarterly (3 Month Plan) or pro-yearly (1 Year Plan).');
    }
    if (planMeta.comingSoon) {
      return fail('PLAN_COMING_SOON', 'Lifetime Plan is coming soon. Please choose 3 Month Plan or 1 Year Plan.');
    }

    const { plan, startedAt, expiresAt } = computeSubscriptionTimestamps(planId);
    const startedIso = startedAt.toISOString();
    const expiresIso = expiresAt ? expiresAt.toISOString() : null;

    const updated = await store.mutate(user.id, (next) => {
      next.subscriptionStatus = 'active';
      next.subscriptionPlan = plan.id;
      next.subscribedAt = startedIso;
      next.subscriptionExpiresAt = expiresIso;
      next.updatedAt = startedIso;
    });

    let subscriptionRecord = null;
    if (typeof store.createSubscriptionRecord === 'function') {
      subscriptionRecord = await store.createSubscriptionRecord({
        userId: updated.id,
        email: updated.email,
        plan: plan.id,
        planLabel: plan.label,
        priceInr: plan.priceInr,
        durationDays: plan.durationDays,
        startedAt,
        expiresAt,
        status: 'active',
        paymentProvider: 'manual',
        paymentStatus: 'paid'
      });
    }

    return ok({
      user: sanitizeUser(updated),
      license: computeLicense(updated),
      subscription: evaluateSubscription(updated),
      record: subscriptionRecord
    });
  }

  function getPaymentConfig() {
    const keys = gateway.getKeys();
    const configured = gateway.isConfigured();
    return ok({
      gateway: 'razorpay',
      configured,
      keyId: configured ? keys.keyId : null,
      currency: keys.currency,
      plans: Object.values(SUBSCRIPTION_PLANS)
    });
  }

  async function createSubscriptionOrder(user, { plan: planId = 'pro-quarterly' } = {}) {
    if (!user) return fail('UNAUTHENTICATED', 'Authentication required.');
    const planMeta = SUBSCRIPTION_PLANS[planId];
    if (!planMeta || planId === 'trial-5-day') {
      return fail('INVALID_PLAN', 'Choose a valid paid subscription plan: pro-quarterly (3 Month Plan) or pro-yearly (1 Year Plan).');
    }
    if (planMeta.comingSoon) {
      return fail('PLAN_COMING_SOON', 'Lifetime Plan is coming soon. Please choose 3 Month Plan or 1 Year Plan.');
    }
    if (!gateway.isConfigured()) {
      return fail(
        'RAZORPAY_NOT_CONFIGURED',
        'Razorpay keys are not configured. Add RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in billium/server/.env.'
      );
    }

    const amountPaise = Math.round(Number(planMeta.priceInr) * 100);
    const keys = gateway.getKeys();
    try {
      const order = await gateway.createOrder({
        amountPaise,
        currency: keys.currency,
        receipt: `blm_${String(user.id).slice(0, 8)}_${Date.now()}`,
        notes: {
          userId: String(user.id),
          email: user.email,
          plan: planMeta.id,
          planLabel: planMeta.label
        }
      });

      return ok({
        keyId: keys.keyId,
        orderId: order.id,
        amount: order.amount,
        currency: order.currency || keys.currency,
        plan: planMeta,
        prefill: {
          name: user.name || '',
          email: user.email || ''
        }
      });
    } catch (err) {
      return fail(err.code || 'PAYMENT_GATEWAY_ERROR', err.message || 'Unable to create Razorpay order.');
    }
  }

  async function verifySubscriptionPayment(
    user,
    {
      plan: planId = 'pro-quarterly',
      razorpay_order_id,
      razorpay_payment_id,
      razorpay_signature
    } = {}
  ) {
    if (!user) return fail('UNAUTHENTICATED', 'Authentication required.');
    const planMeta = SUBSCRIPTION_PLANS[planId];
    if (!planMeta || planId === 'trial-5-day') {
      return fail('INVALID_PLAN', 'Choose a valid paid subscription plan.');
    }
    if (planMeta.comingSoon) {
      return fail('PLAN_COMING_SOON', 'Lifetime Plan is coming soon.');
    }
    if (!gateway.isConfigured()) {
      return fail(
        'RAZORPAY_NOT_CONFIGURED',
        'Razorpay keys are not configured. Add RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in billium/server/.env.'
      );
    }

    const orderId = String(razorpay_order_id || '').trim();
    const paymentId = String(razorpay_payment_id || '').trim();
    const signature = String(razorpay_signature || '').trim();
    if (!orderId || !paymentId || !signature) {
      return fail(
        'VALIDATION_ERROR',
        'razorpay_order_id, razorpay_payment_id, and razorpay_signature are required.'
      );
    }

    const valid = gateway.verifyPaymentSignature({ orderId, paymentId, signature });
    if (!valid) {
      return fail('PAYMENT_VERIFICATION_FAILED', 'Razorpay payment signature verification failed.');
    }

    const { plan, startedAt, expiresAt } = computeSubscriptionTimestamps(planId);
    const startedIso = startedAt.toISOString();
    const expiresIso = expiresAt ? expiresAt.toISOString() : null;

    const updated = await store.mutate(user.id, (next) => {
      next.subscriptionStatus = 'active';
      next.subscriptionPlan = plan.id;
      next.subscribedAt = startedIso;
      next.subscriptionExpiresAt = expiresIso;
      next.updatedAt = startedIso;
    });

    let subscriptionRecord = null;
    if (typeof store.createSubscriptionRecord === 'function') {
      subscriptionRecord = await store.createSubscriptionRecord({
        userId: updated.id,
        email: updated.email,
        plan: plan.id,
        planLabel: plan.label,
        priceInr: plan.priceInr,
        durationDays: plan.durationDays,
        startedAt,
        expiresAt,
        status: 'active',
        paymentProvider: 'razorpay',
        paymentStatus: 'paid',
        razorpayOrderId: orderId,
        razorpayPaymentId: paymentId,
        razorpaySignature: signature
      });
    }

    return ok({
      user: sanitizeUser(updated),
      subscription: evaluateSubscription(updated),
      record: subscriptionRecord,
      payment: {
        provider: 'razorpay',
        orderId,
        paymentId,
        verified: true
      }
    });
  }

  async function getSubscriptionStatus(user) {
    if (!user) return fail('UNAUTHENTICATED', 'Authentication required.');
    const history =
      typeof store.listSubscriptions === 'function' ? await store.listSubscriptions(user.id) : [];
    return ok({
      license: computeLicense(user),
      subscription: evaluateSubscription(user),
      history
    });
  }

  function listPlans() {
    return ok({
      plans: Object.values(SUBSCRIPTION_PLANS)
    });
  }

  async function validateEmailAddress({ email } = {}) {
    const check = validateEmail(email);
    return ok({
      valid: check.valid,
      error: check.error,
      normalized: check.normalized,
      domain: check.domain,
      provider: check.provider,
      strictProvider: config.email.strictProvider,
      accepted: check.valid && (!config.email.strictProvider || check.provider.known)
    });
  }

  function providers() {
    return ok({
      strictProvider: config.email.strictProvider,
      providers: listProviders()
    });
  }

  async function forgotPassword({ email } = {}) {
    const check = validateEmail(email);
    if (!check.valid) return fail('INVALID_EMAIL', check.error);

    const genericMessage = 'If an account exists for that email, a password reset link has been sent.';
    const user = await store.findByEmail(check.normalized);
    if (!user) {
      return ok({ message: genericMessage, delivered: false });
    }

    const token = crypto.randomBytes(32).toString('hex');
    const tokenHash = sha256(token);
    const createdAt = new Date().toISOString();
    const expiresAt = isoFromNow(config.reset.tokenTtlDays);

    await store.mutate(user.id, (next) => {
      next.reset = { tokenHash, createdAt, expiresAt };
      next.updatedAt = createdAt;
    });

    const resetUrl = `${config.publicBaseUrl}/?resetToken=${token}`;
    const delivery = await mailer.sendPasswordResetEmail({
      to: user.email,
      name: user.name,
      resetUrl,
      createdAt,
      expiresAt
    });

    const payload = {
      message: genericMessage,
      delivered: delivery.delivered,
      createdAt,
      expiresAt,
      expiresInDays: config.reset.tokenTtlDays
    };

    if (config.reset.exposeToken) {
      payload.resetToken = token;
      payload.resetUrl = resetUrl;
    }

    return ok(payload);
  }

  async function resetPassword({ token, password } = {}) {
    const rawToken = String(token == null ? '' : token).trim();
    if (!rawToken || !/^[a-f0-9]{64}$/i.test(rawToken)) {
      return fail('INVALID_RESET_TOKEN', 'Reset link is invalid or has already been used.');
    }

    const passwordError = validatePassword(password);
    if (passwordError) return fail('WEAK_PASSWORD', passwordError);

    const tokenHash = sha256(rawToken);
    const user = await store.findByResetTokenHash(tokenHash);
    if (!user || !user.reset) {
      return fail('INVALID_RESET_TOKEN', 'Reset link is invalid or has already been used.');
    }

    const expiresAt = Date.parse(user.reset.expiresAt);
    if (!Number.isFinite(expiresAt) || expiresAt <= Date.now()) {
      await store.mutate(user.id, (next) => {
        next.reset = null;
        next.updatedAt = new Date().toISOString();
      });
      return fail('RESET_TOKEN_EXPIRED', 'Reset link has expired. Request a new one.');
    }

    const passwordHash = await hashPassword(password);
    const changedAt = new Date().toISOString();
    await store.mutate(user.id, (next) => {
      next.passwordHash = passwordHash;
      next.reset = null;
      next.passwordChangedAt = changedAt;
      next.updatedAt = changedAt;
      next.tokenVersion = Number(next.tokenVersion || 0) + 1;
    });

    return ok({
      message: 'Password updated. Log in with your new password.',
      passwordChangedAt: changedAt
    });
  }

  async function logout(user) {
    if (user && user.id) {
      await store.mutate(user.id, (next) => {
        next.activeSessionId = null;
        next.updatedAt = new Date().toISOString();
      });
      if (typeof onSessionChange === 'function') {
        onSessionChange({
          userId: user.id,
          activeSessionId: null,
          reason: 'TOKEN_REVOKED'
        });
      }
    }
    return ok({
      loggedOut: true,
      message: 'Session ended on server and client.'
    });
  }

  return {
    register,
    signup: register,
    login,
    getSession,
    checkSession,
    subscribe,
    getPaymentConfig,
    createSubscriptionOrder,
    verifySubscriptionPayment,
    getSubscriptionStatus,
    listPlans,
    validateEmailAddress,
    providers,
    forgotPassword,
    resetPassword,
    logout,
    detectMailProvider
  };
}

module.exports = { createAuthService, sanitizeUser, buildSession, evaluateSubscription };
