/* Access-token helpers. Tokens are stateless JWTs whose lifetime is expressed
   as "created now + TOKEN_TTL_DAYS (default 7 days)". */
const jwt = require('jsonwebtoken');
const config = require('../config');

const DAY_MS = 24 * 60 * 60 * 1000;

function toIso(seconds) {
  return new Date(seconds * 1000).toISOString();
}

function signAccessToken(user) {
  const token = jwt.sign(
    {
      sub: String(user.id),
      email: user.email,
      emailProvider: user.emailProvider ? user.emailProvider.id : 'other',
      tv: Number(user.tokenVersion || 0)
    },
    config.jwt.secret,
    {
      issuer: config.jwt.issuer,
      audience: config.jwt.audience,
      expiresIn: `${config.jwt.tokenTtlDays}d`
    }
  );

  const decoded = jwt.decode(token);
  return {
    token,
    tokenType: 'Bearer',
    issuedAt: toIso(decoded.iat),
    expiresAt: toIso(decoded.exp),
    expiresInSeconds: decoded.exp - decoded.iat
  };
}

function verifyAccessToken(token) {
  return jwt.verify(token, config.jwt.secret, {
    issuer: config.jwt.issuer,
    audience: config.jwt.audience
  });
}

function msFromNow(days) {
  return Date.now() + days * DAY_MS;
}

function isoFromNow(days) {
  return new Date(msFromNow(days)).toISOString();
}

module.exports = { DAY_MS, signAccessToken, verifyAccessToken, isoFromNow };
