/* Authentication routes. Every endpoint returns the Billium envelope:
   { ok: true, data } or { ok: false, data: null, error: { code, message } }. */
const express = require('express');
const { verifyAccessToken } = require('../utils/jwt');

const STATUS_BY_CODE = {
  VALIDATION_ERROR: 400,
  INVALID_EMAIL: 400,
  WEAK_PASSWORD: 400,
  INVALID_RESET_TOKEN: 400,
  INVALID_PLAN: 400,
  PLAN_COMING_SOON: 400,
  PAYMENT_VERIFICATION_FAILED: 400,
  RAZORPAY_NOT_CONFIGURED: 503,
  PAYMENT_GATEWAY_ERROR: 502,
  UNSUPPORTED_MAIL_PROVIDER: 422,
  USER_EXISTS: 409,
  INVALID_CREDENTIALS: 401,
  UNAUTHENTICATED: 401,
  TOKEN_REVOKED: 401,
  SESSION_SUPERSEDED: 401,
  RESET_TOKEN_EXPIRED: 410
};

const asyncRoute = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

function sendResult(res, result, successStatus = 200) {
  if (result && result.ok) return res.status(successStatus).json(result);
  const code = result && result.error ? result.error.code : 'INTERNAL_ERROR';
  return res.status(STATUS_BY_CODE[code] || 400).json(result);
}

function createAuthRouter({ auth, requireAuth, rateLimit, sessionHub, store, jwtConfig }) {
  const router = express.Router();
  const limited = rateLimit ? [rateLimit] : [];

  router.post(
    '/register',
    ...limited,
    asyncRoute(async (req, res) => sendResult(res, await auth.register(req.body || {}), 201))
  );

  // Alias kept for the existing UI, which calls /api/auth/signup.
  router.post(
    '/signup',
    ...limited,
    asyncRoute(async (req, res) => sendResult(res, await auth.signup(req.body || {}), 201))
  );

  router.post(
    '/login',
    ...limited,
    asyncRoute(async (req, res) =>
      sendResult(
        res,
        await auth.login(req.body || {}, {
          ip: req.ip,
          userAgent: req.get('user-agent') || null
        })
      )
    )
  );

  router.post(
    '/subscribe',
    requireAuth,
    asyncRoute(async (req, res) => sendResult(res, await auth.subscribe(req.user, req.body || {})))
  );

  router.get(
    '/session',
    requireAuth,
    asyncRoute(async (req, res) => sendResult(res, await auth.getSession(req.user)))
  );

  router.get(
    '/session-check',
    requireAuth,
    asyncRoute(async (req, res) => sendResult(res, await auth.checkSession(req.user)))
  );

  router.get(
    '/session-stream',
    asyncRoute(async (req, res) => {
      const token = String((req.query && req.query.token) || '').trim();
      res.setHeader('Content-Type', 'text/event-stream');
      res.setHeader('Cache-Control', 'no-cache');
      res.setHeader('Connection', 'keep-alive');
      if (typeof res.flushHeaders === 'function') res.flushHeaders();

      const writeRevoked = (code, message) => {
        try {
          res.write(`event: session-revoked\ndata: ${JSON.stringify({ code, message })}\n\n`);
        } catch (_) {}
        try { res.end(); } catch (_) {}
      };

      if (!token || !store) {
        return writeRevoked('UNAUTHENTICATED', 'Missing authentication token.');
      }
      let decoded;
      try {
        decoded = verifyAccessToken(token, jwtConfig);
      } catch (err) {
        return writeRevoked(err.name === 'TokenExpiredError' ? 'TOKEN_EXPIRED' : 'INVALID_TOKEN', 'Session is no longer valid.');
      }

      const user = await store.findById(decoded.sub);
      if (!user || Number(decoded.tv || 0) !== Number(user.tokenVersion || 0)) {
        return writeRevoked('TOKEN_REVOKED', 'Session is no longer valid.');
      }
      if (user.activeSessionId && String(decoded.sid || '') !== String(user.activeSessionId)) {
        return writeRevoked('SESSION_SUPERSEDED', 'Logged out because this account was signed in on another computer.');
      }

      res.write('event: ready\ndata: {"ok":true}\n\n');
      if (sessionHub) {
        sessionHub.register(user.id, decoded.sid || '', res);
      }
    })
  );

  router.get(
    '/me',
    requireAuth,
    asyncRoute(async (req, res) => sendResult(res, await auth.getSession(req.user)))
  );

  router.post(
    '/logout',
    asyncRoute(async (req, res) => {
      let targetUser = null;
      const header = req.headers.authorization || '';
      const [scheme, token] = header.split(/\s+/);
      if (/^Bearer$/i.test(scheme || '') && token) {
        try {
          const decoded = verifyAccessToken(token, jwtConfig);
          targetUser = { id: decoded.sub };
        } catch (_) {}
      }
      sendResult(res, await auth.logout(targetUser));
    })
  );

  router.post(
    '/forgot-password',
    ...limited,
    asyncRoute(async (req, res) => sendResult(res, await auth.forgotPassword(req.body || {})))
  );

  router.post(
    '/reset-password',
    ...limited,
    asyncRoute(async (req, res) => sendResult(res, await auth.resetPassword(req.body || {})))
  );

  router.post(
    '/validate-email',
    asyncRoute(async (req, res) => sendResult(res, await auth.validateEmailAddress(req.body || {})))
  );

  router.get('/providers', asyncRoute(async (_req, res) => sendResult(res, auth.providers())));

  return router;
}

module.exports = { createAuthRouter, STATUS_BY_CODE, sendResult };
