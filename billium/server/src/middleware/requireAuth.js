/* Bearer-token authentication middleware.
   Verifies the JWT, re-loads the user from MongoDB or JSON store, and rejects tokens revoked by password change. */
const { verifyAccessToken } = require('../utils/jwt');
const { sendFail } = require('../utils/response');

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

module.exports = { createRequireAuth };
