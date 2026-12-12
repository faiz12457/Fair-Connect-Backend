# Authentication API

The default local server is `http://localhost:3000`. All paths below include
the `/auth` prefix. Send `Content-Type: application/json` when a request has a body.

For a new student, register first, verify the email link, then log in.
Use the returned access token to call `GET /auth/me`.

| Method | Path | Request body | Authentication | Success |
| --- | --- | --- | --- | --- |
| POST | [`/auth/register/student`](#register-a-student) | `name`, `email`, `rollNo`, `department`, `password`, `agree` | Public | 201 |
| POST | [`/auth/verify-email`](#verify-email) | `token` | Public | 200 |
| POST | [`/auth/resend-verification-email`](#resend-verification-email) | `email` | Public | 200 |
| POST | [`/auth/login`](#log-in) | `email`, `password` | Public | 200 |
| GET | [`/auth/me`](#get-the-current-user) | None | Bearer access token | 200 |
| POST | [`/auth/refresh-token`](#refresh-tokens) | None | Refresh cookie and CSRF check | 200 |
| POST | [`/auth/logout`](#log-out) | None | CSRF check, cookie optional | 200 |
| POST | [`/auth/logout-all`](#log-out-everywhere) | None | Bearer access token | 200 |
| POST | [`/auth/forgot-password`](#request-a-password-reset) | `email` | Public | 200 |
| POST | [`/auth/reset-password`](#reset-the-password) | `token`, `password` | Public | 200 |

## Headers and cookies

- **Bearer requests** use `Authorization: Bearer <accessToken>`. Copy the value
  from `data.accessToken` after login or refresh.
- **Browser requests** should use `credentials: "include"` on login, refresh,
  logout, logout-all and reset-password so the browser can accept, send or clear
  the cookie across origins. Use HTTPS for the `Secure` cookie.
- **Refresh and logout** check the request's `Origin` against the origin of
  `FRONTEND_URL`. Browsers set this automatically. In Postman or curl, send
  `X-CSRF-Protection: 1` if `Origin` is absent. An untrusted `Origin` always
  returns `403`, even with that header.
- **Token lifetimes** default to `15m` for access and `7d` for refresh.
  `ACCESS_TOKEN_EXPIRE_TIME` and `REFRESH_TOKEN_EXPIRE_TIME` configure them.
  The server sends `refreshToken` only as an `HttpOnly; Secure; SameSite=None; Path=/`
  cookie. JavaScript cannot read it.

## Reading responses

Success responses contain `statusCode`, `success`, `message` and `data`.
The login example shows the full response. Other examples show only `data`.

**Check the HTTP status before parsing the body.** Express can return HTML for
auth errors. Check `Content-Type` before calling `response.json()`.

| Status | What to check |
| --- | --- |
| 400 | Missing or invalid input, incorrect login credentials, or an unusable email link. |
| 401 | Missing, invalid, expired or revoked authentication token. A refresh token cannot be used as a Bearer access token. |
| 403 | Inactive or unverified account, or a failed CSRF check on refresh or logout. |
| 409 | Email or roll number already registered. |
| 500 | Unexpected server failure, such as a database or configuration error. |

## Register a student

`POST /auth/register/student`

```json
{
  "name": "Ayesha Khan",
  "email": "ayesha@uol.edu.pk",
  "rollNo": "BSCS-F21-118",
  "department": "BSCS",
  "password": "<example-password>",
  "agree": true
}
```

All six fields are required.

| Field | Rules |
| --- | --- |
| `name` | Nonblank, up to 80 characters after trimming. |
| `email` | Unique address at `uol.edu.pk` or a subdomain. Trimmed and lowercased. |
| `rollNo` | Unique. After trimming and uppercasing, must match `^[A-Z]{3,5}-[FS]\d{2}-\d{3}$`. |
| `department` | One of `BSCS`, `BSSE`, `BSAI`, `BSIT`, `BSDS`. |
| `password` | At least 8 characters. |
| `agree` | Boolean `true`. The string `"true"` fails validation. |

**201 Created** returns the following `data` and sends a verification link.

```json
{ "email": "ayesha@uol.edu.pk", "requiresVerification": true }
```

Duplicate emails or roll numbers return `409`. The account is saved before
the email is sent. If delivery fails, try resending the verification email.

## Verify email

`POST /auth/verify-email`

The link opens `${FRONTEND_URL}/verify-email?token=...`. Read the `token`
query parameter on the frontend and send it in the JSON body.

```json
{ "token": "<token-from-verification-link>" }
```

**200 OK** allows the student to log in.

```json
{ "email": "ayesha@uol.edu.pk", "role": "student", "emailVerified": true }
```

Links expire after **24 hours** and work once. Missing, invalid, expired,
superseded or already used tokens return `400`. Use the newest link.

## Resend verification email

`POST /auth/resend-verification-email`

```json
{ "email": "ayesha@uol.edu.pk" }
```

**200 OK** returns `{ "emailSent": true }` even for unknown, inactive or
already verified accounts and during the **60-second** resend cooldown.
This response does not confirm delivery. A new link replaces earlier unused
links for the active, unverified student. A blank email returns `400`.

## Log in

`POST /auth/login`

```json
{ "email": "ayesha@uol.edu.pk", "password": "<example-password>" }
```

**200 OK** sets the refresh cookie and returns this full response.

```json
{
  "statusCode": 200,
  "success": true,
  "message": "Login successful.",
  "data": {
    "accessToken": "<access-jwt>",
    "tokenType": "Bearer",
    "expiresIn": "15m",
    "user": {
      "id": "64f000000000000000000001",
      "name": "Ayesha Khan",
      "email": "ayesha@uol.edu.pk",
      "role": "student",
      "emailVerified": true,
      "studentId": "64f000000000000000000002"
    }
  }
}
```

Incorrect credentials return `400`. Suspended, disabled or unverified accounts
return `403`. Roles are `student`, `recruiter`, `admin` and `super_admin`.
`studentId` can be `null` for users without a student profile.

## Get the current user

`GET /auth/me` requires a Bearer access token. Send no body.

```http
GET /auth/me HTTP/1.1
Host: localhost:3000
Authorization: Bearer <accessToken>
```

**200 OK** returns the current database profile, including account status.

```json
{
  "user": {
    "id": "64f000000000000000000001",
    "name": "Ayesha Khan",
    "email": "ayesha@uol.edu.pk",
    "role": "student",
    "status": "active",
    "emailVerified": true,
    "studentId": "64f000000000000000000002"
  }
}
```

## Refresh tokens

`POST /auth/refresh-token` requires the refresh cookie and the CSRF check.
Send no body. In a browser, use the configured frontend origin.

```js
const response = await fetch(`${apiUrl}/auth/refresh-token`, {
  method: "POST",
  credentials: "include"
});
if (!response.ok) throw new Error(`Refresh failed (${response.status})`);
const { data } = await response.json();
const accessToken = data.accessToken;
```

**200 OK** replaces the cookie and returns a new access token.

```json
{ "accessToken": "<new-access-jwt>", "tokenType": "Bearer", "expiresIn": "15m" }
```

Use the new access token for subsequent Bearer requests. Refresh is stateless.
Previous refresh tokens remain usable while unexpired, the account is eligible
and its token version is unchanged. If refresh returns `401`, sign in again.

## Log out

`POST /auth/logout` requires the CSRF check. Send no body.

**200 OK** returns `{}` and clears the browser's refresh cookie, even if the
cookie is missing or invalid. Discard the access token in the client too.
Previously issued tokens remain valid until they expire or are invalidated.

## Log out everywhere

`POST /auth/logout-all` requires a Bearer access token. Send no body.

**200 OK** returns `{}`, clears the refresh cookie and increments the user's
`tokenVersion`. All existing access and refresh tokens for this user are
rejected on subsequent checks. Discard the local access token.

## Request a password reset

`POST /auth/forgot-password`

```json
{ "email": "ayesha@uol.edu.pk" }
```

**200 OK** returns `{}` with the message “If an eligible account exists for
this email, a password reset link will be sent.” Unknown or inactive accounts
and requests during the **60-second** cooldown receive the same response.
A missing or malformed email returns `400`.

## Reset the password

`POST /auth/reset-password`

Read `token` from `${FRONTEND_URL}/reset-password?token=...` and send it
with the new password.

```json
{ "token": "<token-from-reset-link>", "password": "<new-example-password>" }
```

- Use the latest reset link. Its token contains 64 lowercase hexadecimal
  characters, expires after **15 minutes** and works once.
- The new password must contain at least 8 characters and fit in **72 UTF-8 bytes**.
- Invalid, expired, replaced or used tokens and invalid passwords return `400`.

**200 OK** returns `{}`, clears the refresh cookie and invalidates all existing
access and refresh tokens. Discard the local access token and log in with the
new password.
