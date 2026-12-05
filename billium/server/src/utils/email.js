/* Email validation + mail-provider matching using regular expressions.
   The provider list is intentionally data-driven so callers (and the
   GET /api/auth/providers endpoint) can see exactly which domains match. */

// Practical RFC-5322-style address check (not a full parser).
const EMAIL_REGEX =
  /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/;

const MAX_EMAIL_LENGTH = 254;

// Each provider is matched against the lower-cased domain part of the address.
const MAIL_PROVIDERS = Object.freeze([
  {
    id: 'gmail',
    label: 'Google Gmail',
    pattern: /^(?:gmail|googlemail)\.com$/i,
    example: 'you@gmail.com'
  },
  {
    id: 'outlook',
    label: 'Microsoft Outlook / Hotmail',
    pattern: /^(?:outlook|hotmail|live|msn)\.com$/i,
    example: 'you@outlook.com'
  },
  {
    id: 'yahoo',
    label: 'Yahoo Mail',
    pattern: /^(?:yahoo\.com|yahoo\.co\.in|yahoo\.co\.uk|yahoo\.co\.jp|ymail\.com|rocketmail\.com)$/i,
    example: 'you@yahoo.com'
  },
  {
    id: 'icloud',
    label: 'Apple iCloud Mail',
    pattern: /^(?:icloud\.com|me\.com|mac\.com)$/i,
    example: 'you@icloud.com'
  },
  {
    id: 'proton',
    label: 'Proton Mail',
    pattern: /^(?:protonmail\.com|proton\.me|pm\.me)$/i,
    example: 'you@proton.me'
  },
  {
    id: 'zoho',
    label: 'Zoho Mail',
    pattern: /^zoho\.com$/i,
    example: 'you@zoho.com'
  },
  {
    id: 'rediff',
    label: 'Rediffmail',
    pattern: /^rediffmail\.com$/i,
    example: 'you@rediffmail.com'
  },
  {
    id: 'aol',
    label: 'AOL Mail',
    pattern: /^aol\.com$/i,
    example: 'you@aol.com'
  },
  {
    id: 'yandex',
    label: 'Yandex Mail',
    pattern: /^(?:yandex\.com|yandex\.ru|ya\.ru)$/i,
    example: 'you@yandex.com'
  },
  {
    id: 'gmx',
    label: 'GMX Mail',
    pattern: /^(?:gmx\.com|gmx\.net|gmx\.de|gmx\.at)$/i,
    example: 'you@gmx.com'
  }
]);

function normalizeEmail(email) {
  return String(email == null ? '' : email).trim().toLowerCase();
}

function getDomain(normalizedEmail) {
  const at = normalizedEmail.lastIndexOf('@');
  return at === -1 ? '' : normalizedEmail.slice(at + 1);
}

/**
 * Match an email against the provider regex list.
 * @returns {{id:string,label:string,domain:string,known:boolean}}
 */
function detectMailProvider(email) {
  const normalized = normalizeEmail(email);
  const domain = getDomain(normalized);

  if (domain) {
    for (const provider of MAIL_PROVIDERS) {
      if (provider.pattern.test(domain)) {
        return { id: provider.id, label: provider.label, domain, known: true };
      }
    }
  }

  return { id: 'other', label: 'Other / Custom domain', domain, known: false };
}

/**
 * Validate format + provider.
 * @returns {{valid:boolean,error:string|null,normalized:string,domain:string,provider:object}}
 */
function validateEmail(email) {
  const normalized = normalizeEmail(email);
  const provider = detectMailProvider(normalized);

  if (!normalized) {
    return { valid: false, error: 'Email is required.', normalized, domain: provider.domain, provider };
  }
  if (normalized.length > MAX_EMAIL_LENGTH) {
    return { valid: false, error: `Email must be ${MAX_EMAIL_LENGTH} characters or fewer.`, normalized, domain: provider.domain, provider };
  }
  if (!EMAIL_REGEX.test(normalized)) {
    return { valid: false, error: 'Enter a valid email address (for example name@gmail.com).', normalized, domain: provider.domain, provider };
  }

  return { valid: true, error: null, normalized, domain: provider.domain, provider };
}

/** Serialisable provider metadata for GET /api/auth/providers. */
function listProviders() {
  return MAIL_PROVIDERS.map((provider) => ({
    id: provider.id,
    label: provider.label,
    regex: provider.pattern.source,
    flags: provider.pattern.flags,
    example: provider.example
  }));
}

module.exports = {
  EMAIL_REGEX,
  MAX_EMAIL_LENGTH,
  MAIL_PROVIDERS,
  normalizeEmail,
  getDomain,
  detectMailProvider,
  validateEmail,
  listProviders
};
