# Repository Guidelines

## Project Structure & Module Organization

This Node.js backend uses Express 5, Mongoose, and ES modules. `index.js` configures JSON parsing, cookies, CORS, and authentication routes under `/auth`.

- `routes/authRoutes.js`: POST routes for `/register/student`, `/verify-email`, `/resend-verification-email`, `/login`, `/refresh-token`, `/logout`, `/logout-all`, `/forgot-password`, and `/reset-password`, plus GET `/me`, all under `/auth`.
- `controllers/authcontroller/`: input validation, registration, verification, resend, JWT login, token renewal, logout, current-user, and password reset workflows.
- `models/`: user, student profile, email verification token, and password reset token schemas. `StudentProfile.js` registers the model as `Student`; preserve that name in references.
- `config/`: MongoDB connection and Nodemailer email delivery.
- `utils/`: response/error classes, async handler, verification email template, and shared JWT/cookie helpers in `authTokens.js`.
- `middlewares/`: Bearer authentication (`authMiddleware.js`), cookie endpoint CSRF checks (`cookieAuthMiddleware.js`), and role authorization (`roleMiddleware.js`).
- `tests/auth.test.js`: Node test runner coverage for authentication, token renewal, logout, roles, and cookie behavior using mocked user-model methods.

There is no dedicated static asset directory.

## Build, Test, and Development Commands

- `npm ci`: install dependencies from `package-lock.json`.
- `npm run dev`: start the server with Nodemon reloads.
- `npm start`: run `index.js` with Node.js.
- `npm test`: run the automated suite with `node --test`; tests start a local HTTP server and mock database operations.

There is no build step. The default port is `3000`; `GET /` returns `Hello World!`.

## Coding Style & Naming Conventions

Use ES module imports with explicit `.js` extensions. Prefer two-space indentation, double quotes, and semicolons. Use camelCase for variables/functions and PascalCase for models and utility classes. Preserve existing filenames and import casing.

Keep routes separate from controller logic. Reuse `asyncHandler`, `ApiError`, and `ApiResponse`. No formatter or linter is configured; avoid unrelated formatting changes.

Preserve the existing `utils/verficationEmailTemplate.js` spelling when importing it. `asyncHandler` forwards errors to Express; no custom error-handling middleware is currently mounted in `index.js`, so do not assume every error response uses a JSON envelope.

## Authentication Behavior

- Student registration requires `name`, `email`, `rollNo`, `department`, `password`, and `agree: true`. Emails must use `uol.edu.pk` or a subdomain; roll numbers follow `BSCS-F21-118`. Allowed departments are `BSCS`, `BSSE`, `BSAI`, `BSIT`, and `BSDS`.
- Email verification accepts `{ token }`. Links expire after 24 hours; resend uses a 60-second cooldown and supersedes previous unused tokens.
- Login accepts `{ email, password }`, requires an active, verified account, returns an access token, token type, expiry setting, and public user fields, and sets the `refreshToken` cookie.
- `POST /refresh-token` reads the refresh cookie and issues new access and refresh JWTs. Renewal is stateless: previous refresh tokens remain usable until expiry or a `tokenVersion` change; there are no per-session records or single-use rotation checks.
- `POST /logout` clears the refresh cookie without revoking issued JWTs; clients must discard their access token. `POST /logout-all` requires Bearer authentication, increments `User.tokenVersion`, and clears the cookie.
- `GET /me` requires a Bearer access token and returns public user fields. Authentication loads the current user and checks account eligibility and `tokenVersion`; missing/invalid tokens or stale versions return 401, while inactive/unverified accounts return 403.
- Roles are `student`, `recruiter`, `admin`, and `super_admin`. Mount `roleMiddleware(...allowedRoles)` after `authMiddleware`; authorization uses the current database role. No production route currently mounts role middleware.
- `/refresh-token` and `/logout` require an `Origin` matching the origin of `FRONTEND_URL`, or `X-CSRF-Protection: 1` when `Origin` is absent. An untrusted origin is rejected even if that header is present.
- Forgot-password accepts `{ email }` and returns a generic success message for valid email input, including unknown/inactive accounts and cooldown cases. Reset links point to `${FRONTEND_URL}/reset-password?token=...`, expire after 15 minutes, and use a 60-second resend cooldown.
- Reset-password accepts `{ token, password }`. Passwords must contain at least 8 characters and at most 72 UTF-8 bytes. It atomically consumes the token, updates the password, increments `User.tokenVersion`, and clears the refresh cookie. Existing access and refresh JWTs are rejected on subsequent authentication/refresh checks because their versions no longer match.

## Testing Guidelines

Use the built-in `node:test` runner and `node:assert/strict`; add automated tests under `tests/*.test.js`. No coverage threshold is configured. The current suite mocks `User` methods and does not validate real MongoDB transactions or email delivery. Its test-only JSON error handler does not represent the production error response format.

Run `npm test` for authentication changes. Preserve coverage for JWT claim/type/algorithm validation, account eligibility, current database roles, stale token versions, stateless refresh reuse and concurrency, logout versus logout-all, CSRF checks, database failures, and cookie expiry matching the configured refresh lifetime.

Manually check registration, duplicate email/roll-number rejection, invalid/expired/reused verification tokens, and resend behavior. Check successful login, invalid credentials, unverified/inactive accounts, access-token responses, and refresh-token cookies. Use an isolated transaction-capable database and controlled email recipient.

For password reset, check generic responses for unknown/inactive accounts, cooldown and concurrent requests, email delivery failure, replacement of older links, invalid/expired/reused tokens, password length and UTF-8 byte limits, and transaction rollback. Confirm successful reset increments `tokenVersion`, clears the cookie, rejects the old password, and permits login with the new password for an eligible account.

Use `node --check <file.js>` for syntax checks without starting the server. Report manual checks separately from automated tests, and do not describe mocked tests as database or SMTP integration coverage.

## Commit & Pull Request Guidelines

History includes `fix: ...`; prefer concise imperative subjects with `fix:`, `feat:`, or `docs:` prefixes. Describe affected endpoints, configuration/schema changes, and validation performed. Link relevant issues and provide request/response examples for API changes.

## Security & Configuration

Configure `.env` with `MONGODB_URI`, `EMAIL_USER`, `EMAIL_PASS`, `FRONTEND_URL`, `ACCESS_TOKEN_KEY`, and `REFRESH_TOKEN_KEY`. Optional settings include `PORT`, `ACCESS_TOKEN_EXPIRE_TIME` (default `15m`), `REFRESH_TOKEN_EXPIRE_TIME` (default `7d`), and `BCRYPT_SALT_ROUNDS` (default `12`, integer from `4` to `31`). Never commit credentials or log passwords, raw tokens, or SMTP secrets. Email delivery currently uses Gmail through Nodemailer. `FRONTEND_URL` is also the credentialed CORS origin and must use HTTP or HTTPS for reset links.

MongoDB must support transactions for registration, email verification, verification resend, and password reset (use a replica set or transaction-capable sharded deployment). Preserve bcrypt password hashing, SHA-256 token hashes, atomic token consumption, and HttpOnly refresh cookies. Keep the unique password-reset `userId` index: the cooldown logic depends on one record per user. Token expiry is checked in application code; neither token schema currently defines a TTL index.

Use `utils/authTokens.js` for JWT issuance/verification and refresh cookie options. JWTs use HS256 and include `sub`, `jti`, `type`, `role`, `tokenVersion`, and expiry claims; access and refresh token types are not interchangeable. Preserve database-backed eligibility/version checks when protecting routes.

Refresh cookies use `HttpOnly`, `Secure`, `SameSite=None`, and `Path=/`; account for HTTPS when verifying browser authentication. Their lifetime follows the refresh JWT expiry configured by `REFRESH_TOKEN_EXPIRE_TIME`. Preserve cookie endpoint CSRF checks in addition to credentialed CORS and the `Cache-Control: no-store` headers on login, refresh, logout, logout-all, and current-user responses.
