/* Minimal in-memory fixed-window rate limiter for auth endpoints.
   Good enough for a single-process desktop backend; use Redis/Upstash if
   the auth server is ever scaled horizontally. */
const { sendFail } = require('../utils/response');

function createRateLimiter({ windowMs, max, name = 'auth' }) {
  const hits = new Map();

  const cleanup = setInterval(() => {
    const now = Date.now();
    for (const [key, record] of hits) {
      if (now - record.start >= windowMs) hits.delete(key);
    }
  }, windowMs).unref();

  function middleware(req, res, next) {
    const now = Date.now();
    const key = `${req.ip}:${name}`;
    const record = hits.get(key);

    if (!record || now - record.start >= windowMs) {
      hits.set(key, { start: now, count: 1 });
      return next();
    }

    record.count += 1;
    if (record.count > max) {
      const retryAfter = Math.max(1, Math.ceil((record.start + windowMs - now) / 1000));
      res.setHeader('Retry-After', String(retryAfter));
      return sendFail(res, 429, 'RATE_LIMITED', `Too many attempts. Try again in ${retryAfter}s.`);
    }

    return next();
  }

  middleware.reset = () => hits.clear();
  middleware.stop = () => clearInterval(cleanup);
  return middleware;
}

module.exports = { createRateLimiter };
