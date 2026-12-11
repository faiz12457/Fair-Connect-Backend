# Codex guide: frontend JWT authentication with Axios

Use this document as the implementation brief in the frontend repository.

## Task for Codex

Implement authentication against the existing backend. Inspect the frontend's
`AGENTS.md`, framework, router, state management, environment variables, and
existing auth code first. Adapt to the project structure and reuse its UI.
Implement the changes and run the relevant tests and build checks.

Use **access JWTs in localStorage** and **Axios request/response interceptors**.
The backend stores no sessions or refresh-token records. Keep the refresh JWT
in the backend's HttpOnly cookie. Do not introduce a session library, generate
JWTs in the browser, or put JWT signing secrets in frontend configuration.
The frontend obtains new tokens by calling the refresh endpoint.

## Backend contract

Configure one API base URL using the frontend framework's environment-variable
convention. Use the backend origin as the base, without an `/auth` suffix, for
the paths below. Do not hardcode the production address.

| Method and path | Input | Successful result |
| --- | --- | --- |
| `POST /auth/login` | `{ email, password }` | `data.accessToken`, `data.tokenType`, `data.expiresIn`, `data.user`; sets refresh cookie |
| `POST /auth/refresh-token` | No body | `data.accessToken`, `data.tokenType`, `data.expiresIn`; replaces refresh cookie |
| `GET /auth/me` | Bearer access JWT | `data.user` |
| `POST /auth/logout` | No body | Clears refresh cookie |
| `POST /auth/logout-all` | Bearer access JWT; no body | Invalidates all previous JWTs using the user's tokenVersion; clears cookie |

Successful bodies use `{ statusCode, success, message, data }`. **For Axios,
read the access token from `response.data.data.accessToken` and the user from
`response.data.data.user`.** Axios's outer `data` is the HTTP response body.

User information includes `id`, `name`, `email`, `role`, `emailVerified`, and
`studentId`; `/auth/me` also includes `status`. Roles are exactly `student`,
`recruiter`, `admin`, and `super_admin`.

Access tokens default to 15 minutes; refresh tokens default to seven days.
These are configurable. Use the JWT's numeric `exp` claim for client expiry
checks rather than hardcoding a duration or parsing `expiresIn` as seconds.
Only the backend verifies signatures and grants authorization.

Errors may be HTML or plain text because Express's default error handler is in
use. Branch on HTTP status and show a safe fallback message when the body is
not a JSON object. Do not render an error response as HTML.

## Suggested frontend modules

Adapt these responsibilities to existing files rather than creating duplicates:

- Token storage: read, set, and remove the `accessToken` localStorage key;
  decode expiry safely; guard browser-only access when the app uses SSR.
- Axios clients: a public auth client and a protected API client.
- Auth service: login, shared refresh, current user, logout, and logout-all.
- Auth state/provider/store: user, bootstrap/loading state, authenticated state,
  and temporary connection errors.
- Route guards: authentication and explicit role allowlists.

## Axios setup

Create two Axios instances restricted to this backend's base URL. Set
`withCredentials: true` so login can receive the cookie and refresh/logout can
send it. Send `X-CSRF-Protection: 1` on refresh and logout. The browser controls
the Origin header; do not set it manually. The backend must have FRONTEND_URL
set to the exact frontend origin and credentialed CORS enabled.

Use the public auth client for login, refresh, logout, registration, email
verification/resend, and password-reset requests. It must have **no automatic
refresh interceptor**. In particular, a refresh failure must never recursively
trigger another refresh. Invalid login credentials must not trigger refresh.

Use the protected client for `/auth/me`, `/auth/logout-all`, and protected
business APIs. Do not send its Authorization header to third-party URLs.
Register interceptors once; eject them on cleanup if the framework mounts them
through an effect. Avoid duplicate interceptors during hot reload or remounts.

### Request interceptor: check expiry before sending

1. Read the latest access token from localStorage on every request. Do not use
   a token captured once at module initialization or leave a stale token in
   Axios defaults.
2. Safely decode the JWT payload using a suitable decoder already installed,
   or a tested Base64URL decoder. Catch malformed tokens. Decoding is only an
   expiry hint, not signature verification or proof of the user's role.
3. Consider the token unusable if it is missing, malformed, has no finite
   numeric `exp`, or `exp * 1000 <= Date.now() + 30_000`. The 30-second margin
   avoids sending a token that expires while a request is in flight.
4. If unusable and authentication attempts are allowed, await the shared
   refresh function. If refresh fails, reject this request instead of sending
   an expired token or continuing as an authenticated user.
5. Set `Authorization: Bearer <latestAccessToken>` using the headers API
   supported by the installed Axios version, then return the request config.

No periodic refresh timer is required. Refresh on demand before protected
requests and use the response interceptor as the fallback for server rejection.

### Shared refresh: one request for concurrent callers

Maintain a module-scoped `refreshPromise`. When refresh is already running,
all callers await that promise. Otherwise, create it by making
`publicAuthClient.post('/auth/refresh-token', undefined, config)`.

Validate the successful response, persist the new access token, update auth
state as appropriate, and resolve with the token. Always release the in-flight
promise on success or failure. Do not mark the user fully authenticated from
the refresh response alone; obtain user information through `/auth/me`.

On refresh 401 or 403, remove the local access token and user state, stop
automatic refresh attempts, and route to login once. A network failure,
timeout, or 5xx is a temporary connection error: reject waiting requests and
allow an explicit retry without falsely reporting that credentials expired.
Do not send a protected request using an expired token after such a failure.

### Response interceptor: recover from a 401 once

Handle a protected API 401 even when the client-side expiry check passed; the
clock may differ, the JWT may have been revoked, or the backend may reject it.

1. Ignore canceled requests and requests without a retryable config.
2. If this request has already retried, stop. Clear invalid auth state and
   route to login; never enter an infinite refresh/retry loop.
3. Mark the original request with a private retry flag, such as `_authRetry`.
   If using TypeScript, declare the custom Axios config fields correctly.
4. Compare the token used by the failed request with the token currently in
   localStorage. If a different usable token is already present, use it rather
   than starting another refresh for a delayed response.
5. Otherwise await the same shared refresh function used by the request
   interceptor. Replace the failed request's Authorization header and replay
   it once through the protected client, preserving its method, body, params,
   and cancellation signal. Do not replay a request canceled while waiting.
6. Never refresh for a protected resource's 403, validation error, 404, 5xx, or
   network failure. A resource 403 can simply mean the user's role is denied;
   preserve authentication and show an appropriate access-denied state.

Only retry authentication failures known to occur before the route handler.
Do not automatically retry arbitrary failed mutations or network errors.

## Login, startup, and logout flows

**Login:** use the public client with credentials, store the returned access
JWT, set user state, re-enable authenticated requests, and navigate to an
allowed destination. Preserve existing form validation and loading feedback.

**Startup:** show an auth-loading state while calling `/auth/me` through the
protected client. Its interceptor may refresh a missing or expired token using
the cookie. Deduplicate bootstrap calls. Do not redirect to login before this
check finishes, and show a retry state for temporary network errors.

**Logout:** block new authenticated requests, invalidate in-flight auth results,
and call `/auth/logout` using the public client. Remove accessToken and user
state even if the request fails. Report a cookie-clearing failure rather than
claiming server logout succeeded. After explicit logout, prevent route guards
from immediately silently refreshing and signing the user back in.

**Logout-all:** first obtain a usable access token if necessary, then prevent
new auth work and send `/auth/logout-all` with that Bearer token. Clear local
auth state and invalidate pending results. If the call fails, do not claim
other devices were logged out. Allow the user to retry appropriately.

Coordinate login/logout/refresh with an auth-operation generation counter or
equivalent: a refresh response that started before logout or a newer login must
not overwrite localStorage, update user state, or replay queued requests. Drain
an in-flight refresh before the logout HTTP call when possible, so logout's
cookie clearing occurs after refresh's Set-Cookie response. Cancellation alone
does not guarantee the backend stopped processing a request.

Listen for localStorage changes across tabs so token updates and logout are
reflected in auth state. Suppress silent restoration after an explicit logout
signal. A per-tab refresh promise is sufficient for this stateless backend:
multiple tabs can refresh independently because old refresh JWTs remain valid.
Do not describe the promise as a cross-tab lock or promise immediate token
revocation after current-device logout.

## Authorization and routing

Use the user from `/auth/me` for UI role checks. Define explicit allowed roles
per protected route and show a forbidden page for an authenticated user without
permission. Do not assume Super Admin automatically has every frontend route;
include `super_admin` where intended. The backend remains authoritative.

Current-device logout only removes client credentials. Copied access and
refresh JWTs remain valid until expiry, an account eligibility change, or a
tokenVersion increment. Logout-all and password reset increment tokenVersion.
Refresh renewal provides no single-use guarantee or reuse detection.

## Acceptance checks

Use the frontend's test tools with controlled clocks and mocked HTTP responses.
Verify browser cookie delivery separately against the real backend over HTTPS.

- Login stores `response.data.data.accessToken`; refresh JWT is never stored
  in localStorage or exposed to JavaScript.
- A usable access token is attached without a refresh call.
- Missing, malformed, expired, and soon-expiring access tokens trigger refresh
  before a protected request; the replacement token is stored and attached.
- Several concurrent requests share one in-flight refresh in a tab.
- Protected 401 refreshes and retries once; a second 401 cannot loop.
- A delayed 401 uses an already updated access token without redundant refresh.
- Refresh 401/403 clears auth and redirects once; public login failures and
  protected 403 responses never trigger automatic refresh.
- Network/5xx refresh failures show a retry state without false logout claims.
- Startup restores user information through `/auth/me` without a redirect flash.
- Logout removes localStorage, clears the cookie when successful, and a pending
  refresh cannot restore user state or replay requests afterward.
- Logout-all sends a valid Bearer token and only reports global success when
  the backend confirms it. Test an expired access token before logout-all.
- Role guards cover all four roles; canceled requests do not replay.
- Tabs observe logout/token changes; SSR does not access browser globals.
- Interceptors are not duplicated; existing registration and reset flows work.

Finish by reporting changed files, how to configure the frontend API URL, tests
run, and any real-browser verification that remains incomplete.

## Axios references

Check APIs against the installed Axios version:

- [Interceptors](https://axios-http.com/docs/interceptors)
- [Request configuration and withCredentials](https://axios-http.com/docs/req_config)
