/* BE-08: Licensing, Auth, 5-Day Trial & Subscription Service
   Owner: Backend Developer — Operator auth, 5-day trial enforcement, subscription activation, settings */
const os = require('os');
const crypto = require('crypto');
const { ok, fail } = require('../../shared/contracts');

const TRIAL_DAYS = 5;
const DAY_MS = 24 * 60 * 60 * 1000;
const TRIAL_DURATION_MS = TRIAL_DAYS * DAY_MS;

function hashPassword(password) {
  return crypto.createHash('sha256').update(String(password)).digest('hex');
}

function verifyPassword(user, rawPassword) {
  if (!user) return false;
  if (user.passwordHash) {
    return user.passwordHash === hashPassword(rawPassword);
  }
  return user.password === String(rawPassword);
}

function computeLicenseSnapshot(target, fallbackName) {
  const now = Date.now();
  const isPaid = target.subscriptionStatus === 'active' || target.mode === 'licensed';
  if (isPaid) {
    return {
      mode: 'licensed',
      plan: target.plan || 'pro',
      daysRemaining: null,
      hoursRemaining: null,
      trialStartAt: target.trialStartAt || null,
      trialExpiresAt: null,
      expired: false,
      licenseeName: target.name || target.licenseeName || fallbackName || 'Subscribed Store'
    };
  }

  const trialStartAt = target.trialStartAt || now;
  const trialExpiresAt = target.trialExpiresAt || (trialStartAt + TRIAL_DURATION_MS);
  const remainingMs = Math.max(0, trialExpiresAt - now);
  const expired = remainingMs <= 0;
  const daysRemaining = expired ? 0 : Math.ceil(remainingMs / DAY_MS);
  const hoursRemaining = expired ? 0 : Math.ceil(remainingMs / (60 * 60 * 1000));

  return {
    mode: expired ? 'expired' : 'trial',
    plan: 'trial-5-day',
    daysRemaining,
    hoursRemaining,
    trialStartAt,
    trialExpiresAt,
    expired,
    licenseeName: target.name || target.licenseeName || fallbackName || 'Trial User'
  };
}

function sanitizeUser(u) {
  if (!u) return null;
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    role: u.role,
    trialStartAt: u.trialStartAt || null,
    trialExpiresAt: u.trialExpiresAt || null,
    subscriptionStatus: u.subscriptionStatus || 'trial',
    plan: u.plan || 'trial-5-day'
  };
}

function createLicenseService(db) {
  const getFingerprint = () => `${os.hostname()}-${os.platform()}-${os.arch()}`;

  const syncLicenseState = (state) => {
    const source = state.currentSession
      ? state.users.find(u => u.id === state.currentSession.id) || state.currentSession
      : state.license;
    const snap = computeLicenseSnapshot(source, state.settings && state.settings.shopName);
    if (state.license && state.license.mode === 'demo' && !state.currentSession) {
      snap.mode = snap.expired ? 'expired' : 'demo';
    }
    state.license = snap;
    return snap;
  };

  return {
    getStatus: async () => {
      return db.withTransaction((state) => {
        const snap = syncLicenseState(state);
        return ok({ ...snap, machineFingerprint: getFingerprint() });
      });
    },
    switchDemo: async () => {
      return db.withTransaction((state) => {
        const now = Date.now();
        state.license = {
          mode: 'demo',
          plan: 'trial-5-day',
          daysRemaining: TRIAL_DAYS,
          hoursRemaining: TRIAL_DAYS * 24,
          trialStartAt: now,
          trialExpiresAt: now + TRIAL_DURATION_MS,
          expired: false,
          licenseeName: 'Billium Demo'
        };
        return ok({ ...state.license, machineFingerprint: getFingerprint() });
      });
    },
    generateDeviceRequest: async () => ok({ fingerprint: getFingerprint(), createdAt: new Date().toISOString() }),
    activateFile: async () => {
      return db.withTransaction((state) => {
        if (state.currentSession) {
          const user = state.users.find(u => u.id === state.currentSession.id);
          if (user) {
            user.subscriptionStatus = 'active';
            user.plan = 'lifetime-pc';
          }
          state.currentSession.subscriptionStatus = 'active';
          state.currentSession.plan = 'lifetime-pc';
        }
        state.license = {
          mode: 'licensed',
          plan: 'lifetime-pc',
          daysRemaining: null,
          hoursRemaining: null,
          trialStartAt: state.license ? state.license.trialStartAt : null,
          trialExpiresAt: null,
          expired: false,
          licenseeName: (state.currentSession && state.currentSession.name) || state.settings.shopName
        };
        return ok({ ...state.license, message: 'Subscription / license activated.' });
      });
    },
    subscribe: async ({ plan = 'pro-monthly' } = {}) => {
      return db.withTransaction((state) => {
        const now = Date.now();
        if (state.currentSession) {
          const user = state.users.find(u => u.id === state.currentSession.id);
          if (user) {
            user.subscriptionStatus = 'active';
            user.plan = plan;
            user.subscribedAt = now;
          }
          state.currentSession.subscriptionStatus = 'active';
          state.currentSession.plan = plan;
        }
        state.license = {
          mode: 'licensed',
          plan,
          subscribedAt: now,
          daysRemaining: null,
          hoursRemaining: null,
          trialStartAt: state.license ? state.license.trialStartAt : null,
          trialExpiresAt: null,
          expired: false,
          licenseeName: (state.currentSession && state.currentSession.name) || state.settings.shopName
        };
        return ok({
          license: { ...state.license, machineFingerprint: getFingerprint() },
          user: sanitizeUser(state.currentSession)
        });
      });
    },
    getSettings: async () => ok({ ...db.getState().settings }),
    saveSettings: async (next) => {
      return db.withTransaction((state) => {
        state.settings = { ...state.settings, ...next };
        return ok({ ...state.settings });
      });
    },
    loginUser: async ({ email, password } = {}) => {
      const id = String(email || '').trim().toLowerCase();
      const rawPw = String(password || '');
      if (!id || !rawPw) {
        return fail('INVALID_CREDENTIALS', 'Email/ID and password are required.');
      }

      return db.withTransaction((state) => {
        const found = state.users.find(u => String(u.email || '').trim().toLowerCase() === id);
        if (!found || !verifyPassword(found, rawPw)) {
          return fail('INVALID_CREDENTIALS', 'Invalid email/ID or password.');
        }

        if (!found.trialStartAt) found.trialStartAt = found.createdAt || Date.now();
        if (!found.trialExpiresAt) found.trialExpiresAt = found.trialStartAt + TRIAL_DURATION_MS;

        const snap = computeLicenseSnapshot(found, found.name);
        if (snap.expired && found.subscriptionStatus !== 'active') {
          found.subscriptionStatus = 'expired';
        }

        const safeUser = sanitizeUser(found);
        state.currentSession = safeUser;
        state.license = snap;

        return ok({
          user: safeUser,
          license: { ...snap, machineFingerprint: getFingerprint() },
          expired: snap.expired
        });
      });
    },
    signupUser: async ({ name, email, role = 'cashier', password } = {}) => {
      const cleanName = String(name || '').trim();
      const cleanEmail = String(email || '').trim();
      const rawPw = String(password || '');

      if (!cleanName || !cleanEmail || !rawPw) {
        return fail('VALIDATION_ERROR', 'Name, email/phone, and password are required.');
      }
      if (rawPw.length < 4) {
        return fail('VALIDATION_ERROR', 'Password / PIN must be at least 4 characters.');
      }

      return db.withTransaction((state) => {
        const exists = state.users.some(
          u => String(u.email || '').trim().toLowerCase() === cleanEmail.toLowerCase()
        );
        if (exists) {
          return fail('USER_EXISTS', 'An account with this email or phone already exists. Please Log In.');
        }

        const now = Date.now();
        const trialExpiresAt = now + TRIAL_DURATION_MS;
        const user = {
          id: now,
          name: cleanName,
          email: cleanEmail,
          role,
          passwordHash: hashPassword(rawPw),
          createdAt: now,
          trialStartAt: now,
          trialExpiresAt,
          subscriptionStatus: 'trial',
          plan: 'trial-5-day'
        };
        state.users.push(user);

        const safeUser = sanitizeUser(user);
        const snap = computeLicenseSnapshot(user, cleanName);
        state.currentSession = safeUser;
        state.license = snap;

        return ok({
          user: safeUser,
          license: { ...snap, machineFingerprint: getFingerprint() },
          expired: false
        });
      });
    },
    getSession: async () => {
      return db.withTransaction((state) => {
        const snap = syncLicenseState(state);
        return ok({
          authenticated: Boolean(state.currentSession),
          user: sanitizeUser(state.currentSession),
          license: { ...snap, machineFingerprint: getFingerprint() }
        });
      });
    },
    logoutUser: async () => {
      return db.withTransaction((state) => {
        state.currentSession = null;
        return ok({ loggedOut: true });
      });
    },
    isAuthenticated: () => Boolean(db.getState().currentSession),
    isTrialExpired: () => {
      const state = db.getState();
      const snap = syncLicenseState(state);
      return snap.expired;
    }
  };
}

module.exports = { createLicenseService, TRIAL_DAYS, TRIAL_DURATION_MS };
