/* Subscription routes for plans, status, and plan-based upgrades. */
const express = require('express');
const { sendResult } = require('./authRoutes');

const asyncRoute = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

function createSubscriptionRouter({ auth, requireAuth }) {
  const router = express.Router();

  router.get('/plans', asyncRoute(async (_req, res) => sendResult(res, auth.listPlans())));
  
  router.get(
    '/status',
    requireAuth,
    asyncRoute(async (req, res) => sendResult(res, await auth.getSubscriptionStatus(req.user)))
  );

  router.post(
    '/subscribe',
    requireAuth,
    asyncRoute(async (req, res) => sendResult(res, await auth.subscribe(req.user, req.body || {})))
  );

  return router;
}

module.exports = { createSubscriptionRouter };
