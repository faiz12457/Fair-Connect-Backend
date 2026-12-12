# Authentication API

Run `npm ci`, then `npm start` (or `npm run dev`). Configure `MONGODB_URI`,
`EMAIL_USER`, `EMAIL_PASS`, `FRONTEND_URL`, `ACCESS_TOKEN_KEY`, and
`REFRESH_TOKEN_KEY`. Use strong, separate JWT secrets. Existing registration and
password reset flows require a transaction-capable MongoDB deployment.

## JWT endpoints

| Endpoint | Authentication | Behavior |
| --- | --- | --- |
| `POST /auth/login` | JSON `{ "email": "student@uol.edu.pk", "password": "..." }` | Returns an access JWT and sets a refresh JWT cookie. |
| `POST /auth/refresh-token` | Refresh cookie and CSRF protection below | Returns a new access JWT and replaces the refresh JWT cookie. No request body. |
| `POST /auth/logout` | CSRF protection below | Clears the refresh cookie. No request body. Missing/invalid cookies return success. |
| `POST /auth/logout-all` | Bearer access token | Increments the user's token version, invalidating all existing JWTs, and clears the cookie. |
| `GET /auth/me` | Bearer access token | Returns `{ statusCode: 200, success: true, message: "Success", data: { user: { id, name, email, role, status, emailVerified, studentId } } }`. |

Send access tokens as `Authorization: Bearer <accessToken>`. Refresh responses use
`{ statusCode: 200, success: true, message: "Token refreshed.", data: { accessToken, tokenType: "Bearer", expiresIn: "15m" } }`.
`expiresIn` follows `ACCESS_TOKEN_EXPIRE_TIME` (default `15m`). The refresh cookie
is HttpOnly, Secure, SameSite=None, and scoped to `/`; use HTTPS and
`credentials: "include"` in browser requests. Its lifetime follows
`REFRESH_TOKEN_EXPIRE_TIME` (default `7d`) and renews on refresh.

Cookie-authenticated refresh/logout requests must send the browser's `Origin`
matching the origin of `FRONTEND_URL`. Clients without an Origin header must send
`X-CSRF-Protection: 1`. An untrusted Origin is rejected even with that header.
Keep credentialed CORS restricted to the configured frontend.

No server-side sessions, refresh-token hashes, or per-token records are stored.
Refresh renewal does not invalidate earlier refresh JWTs or detect reuse.
Existing JWTs remain usable until expiry, an account becomes ineligible, or its
token version changes. Logout clears only the browser cookie; it cannot revoke
copied JWTs. Concurrent refresh requests may both succeed.

Access middleware checks JWT signature/expiry/type, account status, email
verification, and database token version.
Password reset's existing token-version increment now invalidates both token
types on subsequent requests. Logout-all uses the same mechanism. This design
has no per-session state, but still reads the user record for account eligibility,
current role, and tokenVersion enforcement.

**Migration:** Legacy JWTs without the required `type` and `jti` claims are
rejected; those users must sign in again. No new database collection or
environment variables are required.

## Frontend localStorage integration

For the complete Codex frontend implementation brief, including Axios expiry
checks, shared refresh, retry handling, and tests, see
[Frontend implementation guide](docs/FRONTEND_CODEX_GUIDE.md).

After successful login or refresh, store `response.data.accessToken` in
`localStorage`. Send it as a Bearer token on protected requests. The refresh JWT
stays in its HttpOnly cookie; JavaScript does not read it.

```js
// After parsing a successful login or refresh JSON response:
localStorage.setItem("accessToken", response.data.accessToken);

const me = await fetch(`${API_URL}/auth/me`, {
  headers: { Authorization: `Bearer ${localStorage.getItem("accessToken")}` },
});

// Logout clears the cookie; remove the frontend access token as well.
try {
  const result = await fetch(`${API_URL}/auth/logout`, {
    method: "POST",
    credentials: "include",
    headers: { "X-CSRF-Protection": "1" },
  });
  if (!result.ok) throw new Error("Could not clear the refresh cookie.");
} finally {
  localStorage.removeItem("accessToken");
}
```

Also remove the local access token after logout-all. This repository contains
only the backend, so localStorage writes belong in the frontend application.

## Protecting routes

```js
import authMiddleware from "./middlewares/authMiddleware.js";
import roleMiddleware from "./middlewares/roleMiddleware.js";

router.get("/reports", authMiddleware, roleMiddleware("admin", "super_admin"), controller);
```

Valid roles are `student`, `recruiter`, `admin`, and `super_admin`. Permissions
are explicit; Super Admin must be included where access is intended. Middleware
uses the current database role, exposing the user document as `req.user` and
`{ userId, role }` as `req.auth`. Invalid authentication returns 401;
ineligible accounts and denied roles return 403. Errors still use Express's
existing error handling, so callers must not assume a JSON error envelope.

## Validation

`npm test` runs Node's test runner against HTTP routes with mocked Mongoose
operations. It covers login, JWT validation, account and role changes, safe user
responses, stateless refresh reuse, concurrent refreshes, logout,
logout-all, CSRF checks, cookie lifetime, and database failures.

These tests mock database operations. Before deployment, check the flows against
an isolated transaction-capable database and test HTTPS cookies in the frontend.
Existing registration, email
delivery, verification, and password-reset transactions require separate checks.

JWT signing and verification use the explicit HS256 algorithm and typed claims;
see the [jsonwebtoken API reference](https://github.com/auth0/node-jsonwebtoken#usage).

## Recruiter and fair APIs

Start with the [Codex frontend guide](docs/FRONTEND_CODEX_GUIDE.md) for the screen-by-screen implementation plan, HTTP and Socket.IO contracts, demo account setup and end-to-end checks.

See the [endpoint reference and frontend setup](docs/RECRUITER_API.md) for all
routes, example requests, response fields, database indexes and rollout steps.
Keep the existing auth configuration and set a separate random `STALL_QR_KEY`
of at least 32 bytes to issue, display and verify posters. Use a MongoDB 5.0+
replica set or transaction-capable sharded deployment. Ensure indexes are built
before accepting registrations or bookings.

Live scanning and candidate updates use **Socket.IO over WebSocket** on the
same port. Students use the `/student` namespace for `share.preview` and
`share.confirm`. Approved recruiters receive `interaction.created` and
`interaction.updated` on the default namespace after commit. Enable WebSocket
upgrades for `/socket.io/` and allow MongoDB database change streams.
See the [socket examples and event contract](docs/RECRUITER_API.md#live-scanning-and-recruiter-updates-over-socketio).

The following paths are relative to `/api/v1`. The existing login, verification,
resend, refresh and logout endpoints stay under `/auth`.

| Access | Methods and paths |
| --- | --- |
| Public | POST `/auth/register/recruiter`, `/auth/invites/accept` |
| Admin | GET `/admin/companies`, `/admin/companies/:id`. PATCH `/admin/companies/:id/approve` or `/admin/companies/:id/reject` |
| Admin | GET/POST `/admin/fairs`, GET/POST `/admin/fairs/:id/stalls`, PATCH `/admin/fairs/:id/status`, POST/DELETE `/admin/stalls/:id/qr` |
| Verified recruiter | GET `/recruiter/company/status`, POST `/recruiter/company/resubmit` (original applicant only) |
| Approved recruiter | GET/PATCH `/recruiter/company`. GET/POST `/recruiter/jobs`, GET/PATCH/DELETE `/recruiter/jobs/:id`, PATCH `/recruiter/jobs/:id/status` |
| Approved recruiter | GET `/recruiter/stall`, `/recruiter/stall/qr`. POST `/recruiter/stall/qr/regeneration-requests` |
| Approved recruiter | GET `/recruiter/candidates` and `/recruiter/candidates/:id`. PATCH `/recruiter/candidates/:id/status`. POST `/recruiter/candidates/bulk-status` and `/recruiter/candidates/:id/notes` |
| Approved recruiter | GET `/recruiter/interviews`, GET/PATCH `/recruiter/interviews/:id`, GET/POST `/recruiter/interviews/slots`, PATCH/DELETE `/recruiter/interviews/slots/:id`, POST `/recruiter/interviews/invite`, `/recruiter/interviews/schedule`, `/recruiter/interviews/now` |
| Approved recruiter | GET `/recruiter/dashboard`, `/recruiter/live`, `/recruiter/pool`, `/recruiter/analytics`, `/recruiter/team`, `/recruiter/team/invitations`. POST `/recruiter/team/invite` |
| Student | POST `/students/shares/preview` and `/students/shares/confirm`. GET `/students/interviews`, GET/PATCH `/students/interviews/:id` |
| Each role | Under `/recruiter`, `/admin` or `/students`, GET `/notifications`, PATCH `/notifications/:id/read` and `/notifications/read-all` |

`npm test` runs the existing mocked suites plus matching tests. Recruiter HTTP
integration tests use an isolated local MongoDB replica set with mocked SMTP
when a local `mongod` is available. Set `TEST_MONGOD` to its executable path on
other installations. Check the reported skip count.
