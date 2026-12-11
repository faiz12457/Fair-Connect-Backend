# Repository Guidelines

## Project Structure & Module Organization

This Node.js backend uses Express 5, Mongoose, and ES modules. `index.js` configures JSON parsing, cookies, CORS, and authentication routes under `/auth`.

- `routes/authRoutes.js`: POST routes for `/register/student`, `/verify-email`, `/resend-verification-email`, and `/login`.
- `controllers/authcontroller/`: input validation, registration, verification, resend, and JWT login workflows.
- `models/`: user, student profile, and email verification token schemas.
- `config/`: MongoDB connection and Nodemailer email delivery.
- `utils/`: response/error classes, async handler, and verification email template.
- `middlewares/`: place shared request middleware here; currently empty.

There are no dedicated test or static asset directories yet.

## Build, Test, and Development Commands

- `npm ci`: install dependencies from `package-lock.json`.
- `npm run dev`: start the server with Nodemon reloads.
- `npm start`: run `index.js` with Node.js.
- `npm test`: placeholder that exits with an error; no tests run.

There is no build step. The default port is `3000`; `GET /` returns `Hello World!`.

## Coding Style & Naming Conventions

Use ES module imports with explicit `.js` extensions. Prefer two-space indentation, double quotes, and semicolons. Use camelCase for variables/functions and PascalCase for models and utility classes. Preserve existing filenames and import casing.

Keep routes separate from controller logic. Reuse `asyncHandler`, `ApiError`, and `ApiResponse`. No formatter or linter is configured; avoid unrelated formatting changes.

## Testing Guidelines

No testing framework or coverage threshold is configured. Add future automated tests under `tests/*.test.js` and wire the runner into `npm test`.

Manually check registration, duplicate email/roll-number rejection, invalid/expired/reused verification tokens, and resend behavior. Check successful login, invalid credentials, unverified/inactive accounts, access-token responses, and refresh-token cookies. Use an isolated transaction-capable database and controlled email recipient.

## Commit & Pull Request Guidelines

History includes `fix: ...`; prefer concise imperative subjects with `fix:`, `feat:`, or `docs:` prefixes. Describe affected endpoints, configuration/schema changes, and validation performed. Link relevant issues and provide request/response examples for API changes.

## Security & Configuration

Configure `.env` with `MONGODB_URI`, `EMAIL_USER`, `EMAIL_PASS`, `FRONTEND_URL`, `ACCESS_TOKEN_KEY`, and `REFRESH_TOKEN_KEY`. Optional settings include `PORT`, `ACCESS_TOKEN_EXPIRE_TIME` (default `15m`), and `REFRESH_TOKEN_EXPIRE_TIME` (default `7d`). Never commit credentials.

MongoDB must support registration and verification transactions. Preserve password hashing, hashed verification tokens, and HttpOnly refresh cookies. Login currently sets `Secure` and `SameSite=None` cookie flags; account for HTTPS when verifying browser authentication.
