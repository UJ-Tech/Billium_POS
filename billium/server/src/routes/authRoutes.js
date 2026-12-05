/* Authentication routes. Every endpoint returns the Billium envelope:
   { ok: true, data } or { ok: false, data: null, error: { code, message } }. */
const express = require('express');

const STATUS_BY_CODE = {
  VALIDATION_ERROR: 400,
  INVALID_EMAIL: 400,
  WEAK_PASSWORD: 400,
  INVALID_RESET_TOKEN: 400,
  INVALID_PLAN: 400,
  UNSUPPORTED_MAIL_PROVIDER: 422,
  USER_EXISTS: 409,
  INVALID_CREDENTIALS: 401,
  UNAUTHENTICATED: 401,
  RESET_TOKEN_EXPIRED: 410
};

const asyncRoute = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

function sendResult(res, result, successStatus = 200) {
  if (result && result.ok) return res.status(successStatus).json(result);
  const code = result && result.error ? result.error.code : 'INTERNAL_ERROR';
  return res.status(STATUS_BY_CODE[code] || 400).json(result);
}

function createAuthRouter({ auth, requireAuth, rateLimit }) {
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
    '/me',
    requireAuth,
    asyncRoute(async (req, res) => sendResult(res, await auth.getSession(req.user)))
  );

  router.post('/logout', asyncRoute(async (_req, res) => sendResult(res, auth.logout())));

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
