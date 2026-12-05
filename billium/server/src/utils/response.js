/* Response envelope shared by every route, matching Billium's { ok, data, error } contract. */

function ok(data = null) {
  return { ok: true, data, error: null };
}

function fail(code, message, details) {
  const error = { code, message };
  if (details !== undefined) error.details = details;
  return { ok: false, data: null, error };
}

function sendOk(res, data = null, statusCode = 200) {
  res.status(statusCode).json(ok(data));
}

function sendFail(res, statusCode, code, message, details) {
  res.status(statusCode).json(fail(code, message, details));
}

module.exports = { ok, fail, sendOk, sendFail };
