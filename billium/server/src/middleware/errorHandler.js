/* Express 404 + error handlers that keep the Billium response envelope. */
const { sendFail } = require('../utils/response');

function notFound(req, res) {
  return sendFail(res, 404, 'NOT_FOUND', `Unknown endpoint: ${req.method} ${req.originalUrl}`);
}

// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  if (err && (err.type === 'entity.parse.failed' || err instanceof SyntaxError)) {
    return sendFail(res, 400, 'INVALID_JSON', 'Request body must be valid JSON.');
  }

  const status = Number(err.status || err.statusCode) || 500;
  if (err.code && (status < 500 || err.name === 'AppError')) {
    return sendFail(res, status, err.code, err.message || 'Request failed.');
  }
  const message =
    status >= 500 && process.env.NODE_ENV === 'production'
      ? 'Internal server error.'
      : err.message || 'Internal server error.';

  if (status >= 500) console.error('[auth-server]', err);
  return sendFail(res, status, status >= 500 ? 'INTERNAL_ERROR' : 'REQUEST_ERROR', message);
}

module.exports = { notFound, errorHandler };
