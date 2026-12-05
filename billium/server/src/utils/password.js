/* Password hashing using Node's built-in scrypt (no native dependencies).
   Stored format: scrypt$<N>$<r>$<p>$<saltHex>$<hashHex> */
const crypto = require('crypto');
const { promisify } = require('util');

const scrypt = promisify(crypto.scrypt);

const PARAMS = Object.freeze({ N: 16384, r: 8, p: 1, keylen: 64 });
const MIN_LENGTH = 8;
const MAX_LENGTH = 128;

function validatePassword(password) {
  const value = String(password == null ? '' : password);
  if (!value) return 'Password is required.';
  if (value.length < MIN_LENGTH) return `Password must be at least ${MIN_LENGTH} characters.`;
  if (value.length > MAX_LENGTH) return `Password must be ${MAX_LENGTH} characters or fewer.`;
  if (!/[A-Za-z]/.test(value)) return 'Password must contain at least one letter.';
  if (!/[0-9]/.test(value)) return 'Password must contain at least one number.';
  return null;
}

async function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const derived = await scrypt(String(password), salt, PARAMS.keylen, {
    N: PARAMS.N,
    r: PARAMS.r,
    p: PARAMS.p
  });
  return ['scrypt', PARAMS.N, PARAMS.r, PARAMS.p, salt.toString('hex'), derived.toString('hex')].join('$');
}

async function verifyPassword(password, stored) {
  try {
    if (typeof stored !== 'string') return false;
    const parts = stored.split('$');
    if (parts.length !== 6 || parts[0] !== 'scrypt') return false;

    const N = Number.parseInt(parts[1], 10);
    const r = Number.parseInt(parts[2], 10);
    const p = Number.parseInt(parts[3], 10);
    const salt = Buffer.from(parts[4], 'hex');
    const expected = Buffer.from(parts[5], 'hex');
    if (!Number.isFinite(N) || !Number.isFinite(r) || !Number.isFinite(p)) return false;

    const derived = await scrypt(String(password), salt, expected.length, { N, r, p });
    return derived.length === expected.length && crypto.timingSafeEqual(derived, expected);
  } catch (_err) {
    return false;
  }
}

module.exports = { MIN_LENGTH, MAX_LENGTH, validatePassword, hashPassword, verifyPassword };
