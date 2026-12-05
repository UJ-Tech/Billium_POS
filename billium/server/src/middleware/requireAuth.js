/* Bearer-token authentication middleware.
   Verifies the JWT, re-loads the user from MongoDB or JSON store, and rejects tokens revoked by password change. */
const { verifyAccessToken } = require('../utils/jwt');
const { sendFail } = require('../utils/response');
const { computeLicense } = require('../services/licenseService');

async function resolveBearerUser(req, store, jwtConfig) {
  const header = req.headers.authorization || '';
  const [scheme, token] = header.split(/\s+/);
  if (!/^Bearer$/i.test(scheme || '') || !token) return { error: 'missing' };

  let decoded;
  try {
    decoded = verifyAccessToken(token, jwtConfig);
  } catch (err) {
    return { error: err.name === 'TokenExpiredError' ? 'expired' : 'invalid' };
  }

  const user = await store.findById(decoded.sub);
  if (!user) return { error: 'missing' };
  if (Number(decoded.tv || 0) !== Number(user.tokenVersion || 0)) {
    return { error: 'revoked' };
  }
  return { user, token };
}

function createRequireAuth({ store, jwtConfig }) {
  return async function requireAuth(req, res, next) {
    try {
      const header = req.headers.authorization || '';
      const [scheme, token] = header.split(/\s+/);

      if (!/^Bearer$/i.test(scheme || '') || !token) {
        return sendFail(
          res,
          401,
          'UNAUTHENTICATED',
          'Provide an Authorization: Bearer <token> header.'
        );
      }

      let decoded;
      try {
        decoded = verifyAccessToken(token, jwtConfig);
      } catch (err) {
        const expired = err.name === 'TokenExpiredError';
        return sendFail(
          res,
          401,
          expired ? 'TOKEN_EXPIRED' : 'INVALID_TOKEN',
          expired ? 'Session expired. Log in again.' : 'Invalid authentication token.'
        );
      }

      const user = await store.findById(decoded.sub);
      if (!user) {
        return sendFail(res, 401, 'UNAUTHENTICATED', 'Account no longer exists.');
      }
      if (Number(decoded.tv || 0) !== Number(user.tokenVersion || 0)) {
        return sendFail(res, 401, 'TOKEN_REVOKED', 'Session is no longer valid. Log in again.');
      }
      if (user.activeSessionId && String(decoded.sid || '') !== String(user.activeSessionId)) {
        return sendFail(
          res,
          401,
          'SESSION_SUPERSEDED',
          'Logged out because this account was signed in on another computer.'
        );
      }
      if (!user.activeSessionId && decoded.sid) {
        return sendFail(res, 401, 'TOKEN_REVOKED', 'Session has been logged out. Log in again.');
      }

      req.auth = decoded;
      req.user = user;
      req.token = token;
      return next();
    } catch (err) {
      return next(err);
    }
  };
}

/* Attaches req.user when a valid Bearer token is present, but never rejects.
   Read-only POS endpoints use this so the KDS can load without a login. */
function createOptionalAuth({ store, jwtConfig }) {
  return async function optionalAuth(req, _res, next) {
    try {
      const resolved = await resolveBearerUser(req, store, jwtConfig);
      if (resolved.user) {
        req.user = resolved.user;
        req.token = resolved.token;
      }
    } catch (_) {
      /* optional auth never blocks the request */
    }
    return next();
  };
}

/* Blocks POS writes when the signed-in user's trial/subscription has expired. */
function requireActiveLicense(req, res, next) {
  if (!req.user) {
    return sendFail(res, 401, 'AUTH_REQUIRED', 'Sign in to continue.');
  }
  const license = computeLicense(req.user);
  if (license.expired) {
    return sendFail(
      res,
      403,
      'TRIAL_EXPIRED',
      'Your 5-day trial or subscription has expired. Choose a plan to continue.'
    );
  }
  req.license = license;
  return next();
}

module.exports = { createRequireAuth, createOptionalAuth, requireActiveLicense };
