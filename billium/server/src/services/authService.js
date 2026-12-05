/* Authentication business logic: register, login, session, forgot/reset password.
   Tokens are stateless JWTs stored by the client (localStorage via token-store.js).
   Account and token timestamps are explicit, and reset tokens expire after
   RESET_TOKEN_TTL_DAYS (default 7 days) from their createdAt. */
const crypto = require('crypto');

const { ok, fail } = require('../utils/response');
const { validateEmail, normalizeEmail, detectMailProvider, listProviders } = require('../utils/email');
const { validatePassword, hashPassword, verifyPassword } = require('../utils/password');
const { signAccessToken, isoFromNow } = require('../utils/jwt');

const sha256 = (value) => crypto.createHash('sha256').update(String(value)).digest('hex');

function sanitizeUser(user) {
  if (!user) return null;
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    emailProvider: user.emailProvider || null,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
    lastLoginAt: user.lastLoginAt || null,
    passwordChangedAt: user.passwordChangedAt || null
  };
}

function buildSession(user) {
  const session = signAccessToken(user);
  return {
    ...session,
    user: sanitizeUser(user),
    createdAt: user.createdAt
  };
}

function validateDisplayName(name) {
  const value = String(name == null ? '' : name).trim();
  if (!value) return 'Name is required.';
  if (value.length < 2) return 'Name must be at least 2 characters.';
  if (value.length > 80) return 'Name must be 80 characters or fewer.';
  return null;
}

function createAuthService({ store, config, mailer }) {
  async function register({ name, email, password } = {}) {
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

    if (store.findByEmail(emailCheck.normalized)) {
      return fail('USER_EXISTS', 'An account with this email already exists. Please log in.');
    }

    const now = new Date().toISOString();
    const user = {
      id: crypto.randomUUID(),
      name: String(name).trim(),
      email: emailCheck.normalized,
      emailProvider: {
        id: emailCheck.provider.id,
        label: emailCheck.provider.label,
        domain: emailCheck.provider.domain,
        known: emailCheck.provider.known
      },
      passwordHash: await hashPassword(password),
      tokenVersion: 0,
      createdAt: now,
      updatedAt: now,
      lastLoginAt: now,
      passwordChangedAt: null,
      reset: null
    };

    try {
      await store.create(user);
    } catch (err) {
      if (err.code === 'USER_EXISTS') return fail('USER_EXISTS', err.message);
      throw err;
    }

    return ok(buildSession(user));
  }

  async function login({ email, password } = {}) {
    const normalized = normalizeEmail(email);
    if (!normalized || !password) {
      return fail('INVALID_CREDENTIALS', 'Email and password are required.');
    }

    const user = store.findByEmail(normalized);
    const passwordOk = user ? await verifyPassword(password, user.passwordHash) : false;
    if (!user || !passwordOk) {
      return fail('INVALID_CREDENTIALS', 'Invalid email or password.');
    }

    const updated = await store.mutate(user.id, (next) => {
      next.lastLoginAt = new Date().toISOString();
      next.updatedAt = next.lastLoginAt;
    });

    return ok(buildSession(updated));
  }

  async function getSession(user) {
    if (!user) return fail('UNAUTHENTICATED', 'Authentication required.');
    return ok({
      authenticated: true,
      user: sanitizeUser(user),
      createdAt: user.createdAt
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
    const user = store.findByEmail(check.normalized);
    if (!user) {
      // Same shape/timing class as success to avoid account enumeration.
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

    // Dev-only: lets you complete the flow without a real mail provider.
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
    const user = store.findByResetTokenHash(tokenHash);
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
      // Invalidate every JWT issued before this password change.
      next.tokenVersion = Number(next.tokenVersion || 0) + 1;
    });

    return ok({
      message: 'Password updated. Log in with your new password.',
      passwordChangedAt: changedAt
    });
  }

  function logout() {
    return ok({
      loggedOut: true,
      message: 'Stateless JWT: delete the token from the client token store.'
    });
  }

  return {
    register,
    signup: register,
    login,
    getSession,
    validateEmailAddress,
    providers,
    forgotPassword,
    resetPassword,
    logout,
    detectMailProvider
  };
}

module.exports = { createAuthService, sanitizeUser, buildSession };
