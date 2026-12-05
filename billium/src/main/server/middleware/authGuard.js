/* Express middleware enforcing operator authentication and 5-day trial / subscription access */
const { fail } = require('../../../shared/contracts');

function createAuthGuards(licenseService) {
  function requireAuth(_req, res, next) {
    if (!licenseService.isAuthenticated()) {
      return res.status(401).json(fail('AUTH_REQUIRED', 'Please sign in or sign up to continue.'));
    }
    return next();
  }

  function requireActiveSubscription(_req, res, next) {
    if (licenseService.isTrialExpired()) {
      return res.status(402).json(
        fail('TRIAL_EXPIRED', 'Your 5-day free trial has ended. Please buy a subscription to continue.')
      );
    }
    return next();
  }

  const protectedAction = [requireAuth, requireActiveSubscription];

  const asyncHandler = (fn) => (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };

  return {
    requireAuth,
    requireActiveSubscription,
    protectedAction,
    asyncHandler
  };
}

module.exports = { createAuthGuards };
