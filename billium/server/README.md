# Billium Auth Server (Express)

Backend focused on **authentication** for Billium, kept in its own folder so the
Electron desktop app (`../src/main`) and this Express API can evolve separately.

What it covers:

- Email + password **register / login / session** with **JWT** access tokens.
- **Client-side token store** (`public/token-store.js`) that persists the JWT in `localStorage`.
- **Mail-provider regex matching** (`src/utils/email.js`) for Gmail, Outlook/Hotmail, Yahoo, iCloud, Proton, Zoho, Rediffmail, AOL, Yandex, GMX, plus a custom-domain fallback.
- Explicit **`createdAt` timestamps with a 7-day lifetime** for sessions and password-reset tokens (configurable).
- **Forgot password / reset password** flow, including token expiry and JWT revocation after a password change.

> This folder is independent of the Electron scaffold. Nothing in `billium/src/` imports it, so existing behavior is unchanged.

## Quick start

```powershell
cd billium/server
npm install
Copy-Item .env.example .env   # optional in development
npm start
```

- Demo UI: <http://127.0.0.1:4310/>
- Health: <http://127.0.0.1:4310/api/health>
- Tests: `npm test`

Without `.env`, development uses an ephemeral JWT secret (tokens stop working
after a restart). Set `JWT_SECRET` for stable tokens.

## Configuration (`.env`)

| Variable | Default | Meaning |
| --- | --- | --- |
| `PORT` / `HOST` | `4310` / `127.0.0.1` | Bind address |
| `JWT_SECRET` | dev-only random | HMAC secret. **Required in production.** |
| `TOKEN_TTL_DAYS` | `7` | JWT lifetime; `expiresAt = issuedAt + 7 days` |
| `RESET_TOKEN_TTL_DAYS` | `7` | Reset-token lifetime from its `createdAt` |
| `DATA_DIR` | `./data` | Where `users.json` and `outbox.log` live |
| `EXPOSE_RESET_TOKEN` | `true` outside production | Returns the reset token/link in the API response for local testing |
| `STRICT_MAIL_PROVIDER` | `false` | When `true`, only the known provider regexes are accepted |
| `PUBLIC_BASE_URL` | `http://127.0.0.1:4310` | Used to build reset links |
| `CORS_ORIGIN` | `*` | Comma-separated origins in production |
| `RATE_LIMIT_WINDOW_MS` / `RATE_LIMIT_MAX` | `900000` / `40` | In-memory limiter on auth endpoints |

## API

All responses use the Billium envelope: `{ ok, data, error }`.

| Method | Path | Auth | Purpose |
| --- | --- | --- | --- |
| `GET` | `/api/health` | — | Liveness + token policy |
| `POST` | `/api/auth/register` | — | Create account, returns JWT |
| `POST` | `/api/auth/signup` | — | Alias of register |
| `POST` | `/api/auth/login` | — | Returns JWT |
| `GET` | `/api/auth/session` | Bearer | Current user + `createdAt` |
| `GET` | `/api/auth/me` | Bearer | Alias of session |
| `POST` | `/api/auth/logout` | — | Stateless; client discards token |
| `POST` | `/api/auth/forgot-password` | — | Issues reset token (7-day expiry) |
| `POST` | `/api/auth/reset-password` | — | Consumes token, revokes old JWTs |
| `POST` | `/api/auth/validate-email` | — | Regex validation + provider detection |
| `GET` | `/api/auth/providers` | — | Supported provider regexes |

### Register

```http
POST /api/auth/register
Content-Type: application/json

{ "name": "Aarav Sharma", "email": "aarav@gmail.com", "password": "Billium123" }
```

```json
{
  "ok": true,
  "data": {
    "token": "<jwt>",
    "tokenType": "Bearer",
    "issuedAt": "2026-12-05T08:00:00.000Z",
    "expiresAt": "2026-12-12T08:00:00.000Z",
    "createdAt": "2026-12-05T08:00:00.000Z",
    "user": {
      "id": "…",
      "name": "Aarav Sharma",
      "email": "aarav@gmail.com",
      "emailProvider": { "id": "gmail", "label": "Google Gmail", "known": true },
      "createdAt": "2026-12-05T08:00:00.000Z"
    }
  },
  "error": null
}
```

The token's `expiresAt` is always `issuedAt + TOKEN_TTL_DAYS` (default **7 days**).

### Forgot password

```http
POST /api/auth/forgot-password
{ "email": "aarav@gmail.com" }
```

- Always returns a generic message (no account enumeration).
- If the account exists, stores `reset = { tokenHash, createdAt, expiresAt }` where
  `expiresAt = createdAt + 7 days`, and writes the link to `data/outbox.log`.
- With `EXPOSE_RESET_TOKEN=true` (dev), the response also includes `resetToken` and `resetUrl`.

### Reset password

```http
POST /api/auth/reset-password
{ "token": "<64-hex token>", "password": "NewBillium456" }
```

On success the reset token is deleted, `passwordChangedAt` is set, and
`tokenVersion` is incremented so **all previously issued JWTs are rejected**
(`401 TOKEN_REVOKED`).

## Mail-provider regex matching

`src/utils/email.js` validates the address format and matches the domain against
regexes:

```js
{ id: 'gmail',   pattern: /^(?:gmail|googlemail)\.com$/i }
{ id: 'outlook', pattern: /^(?:outlook|hotmail|live|msn)\.com$/i }
{ id: 'yahoo',   pattern: /^(?:yahoo\.com|yahoo\.co\.in|yahoo\.co\.uk|…|ymail\.com|rocketmail\.com)$/i }
```

Add a provider by appending one object to `MAIL_PROVIDERS`. With
`STRICT_MAIL_PROVIDER=true`, unknown domains are rejected with
`422 UNSUPPORTED_MAIL_PROVIDER`; otherwise they are accepted and tagged
`{ id: 'other', known: false }`.

## Client-side token store

`public/token-store.js` is a dependency-free module (browser + CommonJS) that:

- saves `{ token, issuedAt, expiresAt, user }` under `localStorage['billium.auth.session.v1']`;
- detects expiry from `expiresAt` (or the JWT `exp` claim);
- attaches `Authorization: Bearer <token>` via `authFetch()`;
- clears the token automatically when an API call returns `401`;
- notifies listeners with `onChange()`.

```js
BilliumTokenStore.setSession(loginResponse.data);
BilliumTokenStore.isAuthenticated();          // false when expired
const res = await BilliumTokenStore.authFetch('/api/auth/session');
BilliumTokenStore.clear();
```

For the Electron renderer, copy or import the same module (it has no Node
dependencies) and keep tokens only in the renderer's `localStorage`. Do not pass
the raw token into the main process beyond explicit IPC calls.

## Security notes

- Passwords are hashed with Node's built-in **scrypt** (`scrypt$N$r$p$salt$hash`); plaintext is never stored.
- Set a strong `JWT_SECRET` and serve over HTTPS in production.
- Keep `EXPOSE_RESET_TOKEN=false` in production and wire a real mailer by replacing `sendPasswordResetEmail()` in `src/services/mailService.js`.
- The rate limiter is in-memory and per-process; use a shared store if you scale out.
- The JSON store (`src/store/userStore.js`) serializes writes in one process. Swap it for `better-sqlite3` when integrating with the desktop data layer.

## Tests

`npm test` runs an end-to-end suite against a temporary data directory:

- provider regex matching (Gmail, Yahoo, custom, invalid);
- register + 7-day JWT timestamps;
- duplicate/weak-password rejection;
- login and protected session access;
- forgot-password `createdAt` + 7-day expiry;
- reset flow, old-password rejection, JWT revocation, reset-token reuse rejection.
