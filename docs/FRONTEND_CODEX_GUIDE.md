# FairConnect frontend implementation guide for Codex

**Target repository** — `Fair-Connect-Frontend` (React, Vite, Redux Toolkit, Axios and React Router).

**Backend** — `fyp-backend` (Express, MongoDB, Socket.IO 4). Contract checked 12 December 2026.

> **Task for Codex** — Implement the HTTP and Socket.IO integrations below in the existing frontend. Start with the two-session test flow. Preserve working authentication, profile and resume features. Replace the relevant prototype reads and writes in each phase, run the tests, then continue through the remaining phases. Keep the current design and mobile layouts. Report unsupported features, changed files and test results. Do not change backend contracts to fit the prototype.

[Demo accounts](#demo-accounts) · [Setup](#setup) · [Authentication](#authentication) · [Student profile](#student-profile) · [Recruiter access](#recruiter-access) · [Live sockets](#live-sockets) · [QR and consent](#qr-and-consent) · [Candidates](#candidates) · [Interviews](#interviews) · [Insights](#insights) · [Team and notifications](#team-and-notifications) · [Admin](#admin) · [Acceptance tests](#acceptance-tests)

## Demo accounts

Sign in at [localhost:5173/login](http://localhost:5173/login) after starting both applications. These are database accounts. Leave `VITE_DEMO_MODE=false`. Use a normal browser profile for the recruiter and a separate browser profile or private window for the student. Two ordinary tabs share the access-token storage and refresh cookie.

| Role | Email | Password source | Expected landing page |
| --- | --- | --- | --- |
| Student · Sara Ahmed (Demo) | `demo.student@demo.uol.edu.pk` | `STUDENT_PASSWORD` | `/student` |
| Recruiter · Hamza Ali (Demo) | `demo.recruiter@fairconnect.example` | `RECRUITER_PASSWORD` | `/recruiter` |

Read the two password fields from the backend's local [`.env.demo.local`](../.env.demo.local). If working from the sibling frontend checkout, the file is `../fyp-backend/.env.demo.local`. Never commit, print, screenshot, bundle or hardcode credentials. Use synthetic fixtures for automated frontend tests.

- Both users were created as active and email-verified. The student completed onboarding. The recruiter owns **FairConnect Demo Labs**, an approved company with a **Full Stack Developer Intern** job.
- The isolated fair **FairConnect Integration Demo** has stall **D-01** in Demo Hall. Its scheduled end is **11 January 2027 at 11:48:28 PKT** (06:48:28 UTC). Read live status, dates, IDs, QR and slots from the backend. Three slots were seeded and expire independently. Create future slots if necessary.
- These accounts share a dedicated demo university. New public registrations use the normal UOL university. A new public student cannot use this demo QR. The two demo accounts have no admin rights. Use a separate authorized university admin for review and fair tests.
- A student can share only once per company per fair. Preserve the first confirmation for the two-browser test. If already shared, use that candidate for pipeline tests. A fresh share needs another eligible student, company or fair in the same university. A new QR alone does not reset the limit.
- A small pool can legitimately have null totals and empty charts. An empty candidate list before consent is correct. A generic account screen after valid login usually means the frontend guard still needs integration.

## Setup

### Phase 1 · Connect the real clients

1. Read the frontend `AGENTS.md`, `package.json`, `vite.config.js`, `src/app/router.jsx`, `src/components/shared/Guards.jsx`, `src/store/store.js` and `src/lib/{config,http,session,tokenStorage,authApi,studentApi}.js`. Check the existing tests under `tests/`. The backend routes, controllers, `services/shareProfile.js`, `services/candidates.js`, `realtime/` and `tests/recruiter.test.js` define the wire format. Companion references are [recruiter API](RECRUITER_API.md) and [student profile API](STUDENT_PROFILE_API.md).
2. In the backend checkout run `npm ci` when dependencies need installing, then `npm start`. Use port 3000 and `FRONTEND_URL=http://localhost:5173` for this setup. The backend needs the configured database, JWT secrets and QR key. Live events require MongoDB change streams. Leave all server secrets in the backend.
3. In the frontend install `npm install socket.io-client@4` and retain both manifest and lockfile changes. Reuse `qrcode.react` for displaying QR posters. It does not decode camera images. Use the existing test runner and components.
4. Set these frontend values in the local environment. Restart Vite after changes. Use `npm run dev -- --port 5173 --strictPort`. In PowerShell use `npm.cmd` if needed.

```dotenv
VITE_API_BASE_URL=
API_PROXY_TARGET=http://localhost:3000
VITE_DEMO_MODE=false
```

Extend the **shared** proxy in `vite.config.js` for dev and preview. Keep the browser's original Origin header for WebSocket upgrades and cookie authentication. Do not enable WebSocket Origin rewriting.

```js
const proxy = {
  '/auth': { target, changeOrigin: true },
  '/api': { target, changeOrigin: true },
  '/socket.io': { target, ws: true, changeOrigin: true },
}
// Use this object for server.proxy and preview.proxy.
```

Use an HTTPS origin for production. The reverse proxy must forward WebSocket upgrades on `/socket.io/`. For direct API access set `VITE_API_BASE_URL` to the trusted backend origin only. Do not append `/api/v1` to the base. The backend allows the configured frontend origin. The port and hostname matter. For a phone test, localhost on the phone points to the phone itself. Use a reachable HTTPS frontend, matching backend `FRONTEND_URL`, and a fresh poster URL from the API.

### Frontend boundaries

| Area | Implementation |
| --- | --- |
| Public requests | Keep `src/lib/authApi.js` and `postAuth` from `http.js`. Existing login handles its own generation and cookie queue. |
| Protected requests | Add thin modules such as `recruiterApi.js`, `interviewApi.js`, `notificationsApi.js` and `adminFairApi.js`. Import the existing `apiClient`. Follow `studentApi.js` for cancellation, envelope validation and safe messages. |
| Live state | Add a session-scoped provider with one socket per active role. Share it between the shell and its pages. Keep sockets, timers, AbortControllers and sensitive values out of Redux actions and persisted state. |
| Recruiter data | Replace `src/pages/recruiter/common.js` seed joins with API-backed selectors or context. `useSession().user` is authoritative. Its current company/student lookups use prototype arrays and can be null for real users. |
| Student data | Reuse `StudentProfileContext.jsx` for profile screens. `ShareConsent.jsx` lives outside `StudentShell`. Provide the student socket above both route trees, or mount a shared session-scoped provider at each boundary with proper cleanup. |
| Admin data | Replace `useAdmin()` demo dependencies on the supported pages. Guard unintegrated pages separately so they never show invented data for a live account. |

Remove relevant `DEMO_MODE` branches, seeded lookups, `actions.*` demo mutations, `onStoreEvent` simulation and unconditional success toasts from every integrated path. Keep unrelated prototype modules isolated. The integrated paths must also use the real API when the flag is true. Preserve the frontend's existing authentication storage policy through its helper APIs. Do not introduce additional token stores.

### HTTP conventions

Every entry below includes the **entire request path**. Fields in braces describe JSON bodies. For GET requests pass listed fields as query parameters. A question mark marks an optional field. Send only documented keys. No body on GET. IDs are 24 hexadecimal characters. Use the returned `id` or `_id` as documented. Convert to a consistent UI ID at the API boundary without replacing related IDs.

Successful JSON responses contain `{ statusCode, success: true, message, data }`. Tables describe `data`. Default success is 200 except where listed. The root health response is text. New API errors have `{ statusCode, success: false, message }`. Student validation can include `errors`. Legacy auth errors may be HTML. Never render a server stack, raw HTML or an Axios error object.

```js
import { apiClient } from '@/lib/http'

export async function request(method, url, { params, data, signal, expected = 200 } = {}) {
  const response = await apiClient.request({ method, url, params, data, signal })
  const result = response.data
  if (response.status !== expected || result?.success !== true ||
      !result.data || typeof result.data !== 'object' || Array.isArray(result.data)) {
    throw new Error('Unexpected API response.')
  }
  return result.data
}

export const loadLive = (fairId, signal) =>
  request('get', '/api/v1/recruiter/live', { params: fairId ? { fairId } : {}, signal })

export const inviteCandidate = (interactionId, slotIds, mode, message) =>
  request('post', '/api/v1/recruiter/interviews/invite', {
    data: { interactionId, slotIds, mode, message }, expected: 201,
  })
```

Validate each returned model before rendering. Build URLs from trusted constants plus validated IDs. Normalize errors before dispatch. Ignore canceled and superseded requests. Use `authGeneration()` plus account ID to isolate responses, clear caches at logout or identity change, and abort obsolete searches. Distinguish first load, stale data, empty results, retryable failure and denied access. Disable duplicate submits and show success only after confirmation.

- Paginated lists default to page 1 and limit 25. Positive integer limits go up to 100. Omit unused optional parameters, blanks, `all`, `false` flags and duplicate query keys. Only candidate and admin company lists provide `total`. Other paginated lists can use a short page to detect the end.
- 400 means check fields or invalid links. 401 uses the existing single-flight refresh with one replay. 403 may mean a wrong role, approval gate, hidden fair or locked live view. Do not refresh credentials for an ordinary 403. 404 can mean missing or inaccessible. Clear inaccessible data.
- 409 requires a fresh read and a user decision. Show `Retry-After` for 429 when available. Distinguish HTTP delivery failures (502), unavailable live or QR service (503), and offline or timeout states. Never automatically repeat an uncertain write.
- For browser downloads use only authorized data. Escape spreadsheet formula prefixes in CSV fields and quote CSV correctly. Display backend text as text and limit external links to safe HTTP(S) URLs.

## Authentication

### Phase 2 · Preserve login and enable registration

| Method and endpoint | Request and access | Expected result |
| --- | --- | --- |
| `GET /` | Direct backend health check | Text `Hello World!`. The Vite root serves the SPA. |
| `POST /auth/register/student` | Public `{name,email,rollNo,department,password,agree:true}` | 201 `{email,requiresVerification:true}` |
| `POST /api/v1/auth/register/recruiter` | Public `{companyName,industry,city,website,name,title,email,password}` | 201 `{email,requiresVerification:true}` |
| `POST /auth/verify-email` | Public `{token}` | `{email,role,emailVerified:true}` |
| `POST /auth/resend-verification-email` | Public `{email}` | Generic `{emailSent:true}`. Observe 60-second cooldown. |
| `POST /auth/login` | Public `{email,password}`, credentials included | `{accessToken,tokenType,expiresIn,user}` plus HttpOnly refresh cookie |
| `GET /auth/me` | Bearer | `{user}` with current role, status, verification, name, email, id, studentId and recruiter companyId/title where applicable |
| `POST /auth/refresh-token` | Refresh cookie, CSRF, no body | `{accessToken,tokenType,expiresIn}` and renewed cookie |
| `POST /auth/logout` | CSRF, credentials included, no body | `{}`. Clear local access and disconnect immediately. |
| `POST /auth/logout-all` | Bearer, no body | `{}`. All previous tokens become stale. |
| `POST /auth/forgot-password` | Public `{email}` | Generic success with `{}`, including unknown addresses |
| `POST /auth/reset-password` | Public `{token,password}` | `{}`. Clear session and return to login. |
| `POST /api/v1/auth/invites/accept` | Public `{token,password,name?,title?}` | 201 `{status:"account_created"}`. Sign in separately. |

Preserve `login`, `bootstrapAuth`, `loginDestination`, `logout`, `refreshAccessToken`, `readToken`, `usableToken` and the existing storage-event handlers. The Axios interceptors already protect backend origins and coalesce refresh requests. Use the existing cookie queue and CSRF config. Refresh/logout require the configured browser Origin, or `X-CSRF-Protection: 1` if Origin is absent. An untrusted Origin fails even with the header. Refresh cookies use Secure, HttpOnly and SameSite=None. Check HTTPS and cookie policy if login succeeds but restoring an expired session fails.

1. In `src/app/router.jsx` remove the demo gate from `/register/recruiter`. Keep `ChooseRole.jsx` and `RegisterRecruiter.jsx`. Require all eight fields. In `src/lib/authApi.js` replace the simulated call with the existing internal `request('register', 'register:recruiter', '/api/v1/auth/register/recruiter', body)`. This helper differs from the protected example above. Trim email and lowercase it. Keep the password unchanged. Do not send role, status or companyId.
2. Change the verification result check from student-only to `['student', 'recruiter'].includes(response.role)`. Keep `emailVerified === true`. On registration success set `rememberPendingEmail(result.email)`, `markResent(result.email)` and navigate to `/verify-email` with `state: {email: result.email, registered: true}`. Preserve direct token link handling, retry and URL cleanup. Verification lasts 24 hours. Superseded or expired links require a fresh link. A recruiter registration 502 can mean the account was saved. Offer resend.
3. Student email must use uol.edu.pk or a subdomain. Use the existing roll format such as `BSCS-F21-118`. Programs are BSCS, BSSE, BSAI, BSIT and BSDS. Work email excludes Gmail, Yahoo, Hotmail and Outlook. Use a domain or HTTP(S) website without credentials. Recruiter registration, invite acceptance and reset require 8+ characters and at most 72 UTF-8 bytes. Check `new TextEncoder().encode(password).length`. Reset links expire after 15 minutes. Never send the form's confirm-password field.
4. Add `/accept-recruiter-invite?token=...` separately from the administrator invite screen. Keep the single-use 72-hour token in component memory and remove it from the URL. Submit the **raw** token using the public client. Do not hash it in the browser or send an email or company. Accept sets a verified recruiter account. There is no invite inspection endpoint. The existing `postAuth` helper overwrites the response's `status` with the HTTP code. Use `publicAuthClient.post` directly if validating `response.data.data.status` here.
5. Show generic duplicate feedback for a 409. Normalized company names are unique per university. Additional teammates join by invitation. Registration is limited to 10 per IP per hour and invite acceptance to 15.

## Student profile

Preserve `src/lib/studentApi.js` and `StudentProfileProvider`. All routes below use student Bearer authentication. Existing completed onboarding must remain usable without a new wizard.

| Method and endpoint | Request | Result |
| --- | --- | --- |
| `GET /api/v1/students/me` | None | `{profile}` for the signed-in student |
| `PATCH /api/v1/students/me` | Nonempty subset of editable profile fields | `{profile}` |
| `POST /api/v1/students/me/onboarding` | Profile edits or `{}`, once | `{profile}` with onboarded true. On 409 reload. |
| `PATCH /api/v1/students/me/privacy` | Top-level `{showCgpa?,showLinks?,hiddenFairs?}` | `{privacy}` |
| `POST /api/v1/students/me/resume` | FormData with one PDF field named `resume`, at most 5 MiB | `{resume,download}` |
| `GET /api/v1/students/me/resume` | None | `{resume,download}` with short-lived `url` and `expiresAt` under download |

Editable fields are name, phone, batch, semester (integer 1–8), cgpa (number 0–4), skills, certifications, bio, fyp (title, abstract, stack, supervisor) and links (github, linkedin, portfolio). Phone accepts 7–15 digits with an optional leading + or an empty string. Use string arrays and nested objects. Omit identity fields. Privacy accepts booleans and an array of valid fair IDs. Arrays replace the saved arrays. Do not clear other hidden fairs when toggling one. Recreate multipart data for an auth retry, let the browser set the boundary and fetch a fresh download link on demand.

## Recruiter access

### Phase 3 · Open the right shell and replace prototype data

Change `RecruiterShell.jsx` to use `<RequireRole role="recruiter" integrated>` once it can load from the real API. Keep the role check. `Guards.jsx` currently shows `LiveAccountDashboard` for shells missing this prop. Scope the new provider to the authenticated recruiter. Fetch status first. A null company while loading must not render the pending view.

| Method and endpoint | Request | Result |
| --- | --- | --- |
| `GET /api/v1/recruiter/company/status` | Verified recruiter | `{name,industry,city,website,status,rejectReason?,submittedAt,canResubmit}` |
| `POST /api/v1/recruiter/company/resubmit` | Original applicant sends all of `{companyName,industry,city,website}` | `{status:"pending"}` |
| `GET /api/v1/recruiter/company` | Approved recruiter | `{company}` with `company.id` |
| `PATCH /api/v1/recruiter/company` | Nonempty editable subset | `{company}` |
| `GET /api/v1/recruiter/jobs` | Optional `status` | `{jobs}` excluding archived jobs |
| `POST /api/v1/recruiter/jobs` | Job fields | 201 `{job}` |
| `GET /api/v1/recruiter/jobs/:id` | Job ID | `{job}` |
| `PATCH /api/v1/recruiter/jobs/:id` | Edited job fields | `{job}` |
| `PATCH /api/v1/recruiter/jobs/:id/status` | `{status:"paused"}` or active | `{job}` |
| `DELETE /api/v1/recruiter/jobs/:id` | No body | `{job}` with deletedAt. Remove from active lists. |

- **Pending.jsx** — For pending, rejected or suspended companies, show the actual state, reason when supplied, a status refresh action and logout. Only offer resubmission when `canResubmit` is true. Map returned `name` to input `companyName`. The status and resubmission endpoints are the only preapproval exceptions. Pending companies cannot open the recruiter socket. Recheck on focus or user request. Once approved load company and dashboard, then render the protected routes.
- **StallProfile.jsx** — Submit only changed industry, city, website, size, color, perks and about. About is 40–5000 characters. Blank website clears it. Color is # plus six hex digits. Keep the exact en-dash size strings `1–50`, `50–200`, `200–500`, `500–1,000`, `1,000–5,000` or `5,000+`. Never include company name, ownership or review fields.
- **Jobs.jsx and JobEditor.jsx** — Use `job._id` for edits. Validate nonblank title, at least one skill and department, description of 30–10000 characters, numeric minCgpa from 0 to 4, and positive integer capacity. Reject blank numeric fields before conversion. Type is Full-time, Internship, Part-time or Trainee. Status is active or paused. Location and certifications are optional. Arrays allow up to 50 items of up to 80 characters each. New jobs default to Full-time and active. Retain historical candidate job titles after edits or deletion.

Example job body

```json
{
  "title": "Frontend Intern",
  "type": "Internship",
  "skills": ["React", "JavaScript"],
  "minCgpa": 2.5,
  "departments": ["BSCS", "BSSE"],
  "description": "Build accessible dashboards for campus recruiting.",
  "certifications": [],
  "capacity": 2,
  "location": "Lahore",
  "status": "active"
}
```

## Live sockets

### Phase 4 · Connect the student and approved recruiter

Use **Socket.IO 4 over WebSocket** for live scanning and recruiter updates. REST supplies snapshots, recovery and normal CRUD. No dashboard polling, interval-based refresh, simulated events or client-selected rooms. The server listens on the backend HTTP port and uses transport path `/socket.io/`. Namespaces and HTTP paths are separate.

| Session | Namespace | Startup |
| --- | --- | --- |
| Verified, active student | `/student` | After authenticated bootstrap, including the direct consent route |
| Verified, active recruiter with approved company | `/` | After company status resolves to approved |
| Pending, rejected or suspended company, admin, super_admin, signed-out user | None | Use their supported HTTP routes only |

Create `src/lib/liveSocket.js`. The following factory prepares one connection. The provider must register its listeners **before** calling `connect()`. Use the existing auth helpers to get a fresh token for every handshake, including a network reconnect. The handshake accepts the raw access JWT in `auth.token`. The QR token belongs only in the two scan commands.

```js
import { io } from 'socket.io-client'
import { API_BASE_URL } from './config'
import { authBlocked, authGeneration, refreshAccessToken } from './http'
import { readToken, usableToken } from './tokenStorage'

export function createLiveSocket(role) {
  if (!['student', 'recruiter'].includes(role)) throw new Error('Unsupported role')
  const generation = authGeneration()
  const origin = new URL(API_BASE_URL || '/', window.location.origin).origin
  const namespace = role === 'student' ? '/student' : '/'
  const current = () => generation === authGeneration() && !authBlocked()
  return io(origin + namespace, {
    path: '/socket.io/',
    autoConnect: false,
    transports: ['websocket'],
    forceNew: true,
    auth: async done => {
      if (!current()) return done({})
      try {
        const saved = readToken()
        const token = usableToken(saved) ? saved : await refreshAccessToken()
        done(current() ? { token } : {})
      } catch {
        done({})
      }
    },
  })
}
```

**Connection lifecycle**

1. Keep the socket in a provider ref. Attach handlers once per authenticated account and generation. Do not create a socket for every page, modal or render. Clean up named handlers with `off(event, handler)`, disconnect and cancel pending work on logout, account switch, unmount and hot reload. Test double mounting under React StrictMode.
2. On `connect` (including reconnection) invalidate old requests, start a new snapshot and queue arriving events by interaction ID until it resolves. If events arrived while the snapshot was in flight, reconcile with one coalesced fresh read. The backend supplies no event version or replay cursor. Do not let an older HTTP response resurrect a removed profile. Limit invalidation requests to affected views and combine bursts.
3. On transport disconnect show a stale or reconnecting indicator. Disable scanning and sharing while disconnected or interrupted. Do not buffer consent commands. A failed acknowledgement is an uncertain outcome. Never auto-submit it over another transport.
4. On `connect_error` with `UNAUTHORIZED`, check the current auth generation, refresh at most once if needed, restore `/auth/me`, and recheck company status before manually reconnecting. The server gives the same handshake error for invalid credentials and an ineligible role. Stop on persistent denial. On `LIVE_UNAVAILABLE` offer retry with bounded backoff. Namespace rejection needs explicit reconnection.
5. On `session.revoked`, the server closes the socket. For `TOKEN_EXPIRED`, use a newer usable token if HTTP already renewed it, otherwise await the existing shared refresh. Reconnect after the disconnect if the session is still current. For `ACCESS_CHANGED`, immediately clear private views and recheck the account and approval. Sign out if revoked. Do not loop on 403.
6. On `sync.interrupted`, mark live views stale and block scan commands. On `sync.required`, reload authorized snapshots before declaring the view synchronized. Dispose of pending QR, private candidate and interview data when eligibility changes. Clear the socket explicitly on ordinary logout because clearing a refresh cookie does not revoke the access JWT.

### Server events

| Event | Audience and payload | UI action |
| --- | --- | --- |
| `interaction.created` | Company · candidate summary | Insert once by `id`, rank and show a new-share indicator for the selected live fair. |
| `interaction.updated` | Company · candidate summary | Replace the summary. Reload open detail for notes/history and recheck filter membership. |
| `candidates.changed` | Company · `{fairId}` | A student profile or visibility changed. Immediately clear affected private rows, cached detail, selection and exports. Invalidate in-flight results and reload authorized lists, interviews and insights. |
| `interview.updated` | Company · `{id,fairId,interactionId,status}` | Reload interview, related candidate and board. Students use their own notification event to refresh interviews. |
| `slot.updated` | Company · `{id,fairId}` | Refresh availability and open scheduling dialogs. Apply successful DELETE locally. A deleted slot has no full change document. |
| `stall.updated` | Company · `{id,fairId}` | Refresh assignment. Discard obsolete poster data and fetch an active QR again if needed. |
| `job.updated` | Company · `{id}` | Reload jobs and dashboard. Preserve any unsaved editor changes. |
| `company.updated` | Company · `{id}` | Recheck status and profile. Suspension can instead trigger session revocation. |
| `fair.status_changed` | Connected users at this university · `{fairId,status}` | Refresh current fair and selected board. Recheck scan eligibility. Never mix records across fairs. |
| `notification.created`, `notification.read` | Recipient · `{id}` | Refresh unread count and inbox. Load the notification to identify the affected resource. No message accompanies the event. |
| `session.revoked` | Affected connection · `{reason}` | Follow the recovery steps above. |
| `sync.interrupted`, `sync.required` | All connected clients · no payload | Suspend updates, then recover from a snapshot. |

Candidate updates can arrive before the student receives an acknowledgement. Treat events as the current authorized state, without assuming one event per historical transition. For the leaderboard, order by score descending and ID ascending on ties. Keep only 100 rows. Recent shares use sharedAt descending, then ID descending, capped at ten. Load totals and distributions from the API because local slices are incomplete. Use a single refresh on fair expiry if needed. Expiry by wall clock alone may have no database change event.

## QR and consent

| Method and endpoint | Request | Result |
| --- | --- | --- |
| `GET /api/v1/recruiter/stall` | Optional `fairId` | `{fair,stall}`. Handle 404 when unassigned. |
| `GET /api/v1/recruiter/stall/qr` | Optional `fairId` | `{url,number,expiresAt}` for an active poster |
| `POST /api/v1/recruiter/stall/qr/regeneration-requests` | `{}` or `{fairId}` | 202 `{status:"requested"}`. Duplicate pending requests return 409. |
| `POST /api/v1/students/shares/preview` | Student `{token}` | Same data as the preview acknowledgement |
| `POST /api/v1/students/shares/confirm` | Student `{token,consent:true}` | 201, same data as the confirmation acknowledgement |

The last two HTTP endpoints are supported equivalents for a separate explicit HTTP flow or API testing. Implement the live scan path using **both socket commands** below. Never send both HTTP and socket writes for a single click.

**Recruiter poster** — In `StallQR.jsx` use `stall.number`, `zone`, `requestedAt` and flat `qrStatus` (none, active or revoked). Render the exact returned URL with `QRCodeCanvas` or `QRCodeSVG`. Print, download and copy only an active poster. Do not assemble it from IDs or a prototype `stall.qr.code`. When closed, revoked or replaced, remove the old URL and disable its controls. A recruiter can request regeneration. Only an admin may issue or revoke.

**Student scanning** — In `StudentShell.jsx` extend the existing `available` logic to cover integrated scan, shared confirmation, interviews and notifications pages. Use a dynamic route match for `/student/shared/:interactionId`. In `src/app/router.jsx` apply the student-only `integrated` guard to `/c/:companyId/:fairId`. Keep the shared screen independent of demo interactions. On refresh with no confirmation state, show a neutral message and link to available navigation. There is no student interaction lookup endpoint.

1. In `Scan.jsx` remove simulated stall search, seeded QR matching and fabricated camera detections. Support a trusted poster URL and a manual paste option. Use browser camera APIs with feature detection, secure context, permission handling and stream cleanup. Pause decoding after detection. A stall number alone cannot identify a secure QR.
2. Parse the intended frontend origin and route `/c/:companyId/:fairId?t=<token>` with the configured router basename. Accept exactly one lowercase 64-character hexadecimal token. Reject foreign origins, malformed paths, repeated parameters and arbitrary redirects. Keep the token in memory and remove it from browser history. Avoid passing a raw token through the existing generic `returnTo` query. For signed-out scans use a memory-only pending scan while routing through login, then resume as the authenticated student. If the page reloads and the token is lost, request a rescan.
3. `ShareConsent.jsx` must show the **server's** company name, fair name, stall number, privacy choices and notice before enabling the Share button. Do not infer identity from the path or send companyId, fairId, studentId or room. If onboarding or privacy blocks sharing, link to the existing student settings. Preview creates no record.
4. On an explicit click lock the button, send one confirmation, inspect the acknowledgement and show success only on 201. Cancel discards the token. Do not share from a mount effect, camera callback, reconnect or timeout handler. A duplicate 409 does not provide a new interaction ID. Show a clear already-shared or unavailable state based on the known context. Clear sensitive data when leaving.
5. Treat an invalid, revoked or replaced code as unavailable (404). Closed or upcoming fair gives 409, incomplete or hidden profile 403, unavailable service 503. The socket accepts 60 commands per minute per connection. The server ignores commands without an acknowledgement. Never enable debug logs that print tokens or payloads.

```js
export async function scanCommand(socket, event, token, ready) {
  if (!ready || !socket.connected) throw new Error('Scanner is reconnecting')
  if (!['share.preview', 'share.confirm'].includes(event)) throw new Error('Invalid command')
  const confirm = event === 'share.confirm'
  const body = confirm ? { token, consent: true } : { token }
  const reply = await socket.timeout(8000).emitWithAck(event, body)
  if (reply?.success !== true || reply.statusCode !== (confirm ? 201 : 200)) {
    throw Object.assign(new Error('Scan request declined'), { status: reply?.statusCode })
  }
  return reply.data
}
```

| Command | Payload | Successful acknowledgement data |
| --- | --- | --- |
| `share.preview` | `{token}` | 200 `{company,fair,number,showLinks,showCgpa,notice}`. Company and fair are strings. |
| `share.confirm` | `{token,consent:true}` | 201 `{interactionId,status:"pending"}`. Only the eligible company receives the new profile. |

## Candidates

### Phase 5 · Pipeline, match results and notes

| Method and endpoint | Request | Result |
| --- | --- | --- |
| `GET /api/v1/recruiter/candidates` | Optional fairId, jobId, status, department, skills, q, sort, page, limit | `{candidates,page,limit,total}` |
| `GET /api/v1/recruiter/candidates/:id` | Interaction ID | `{candidate}` with history and company notes |
| `PATCH /api/v1/recruiter/candidates/:id/status` | `{status}` | `{updated:[id],status}` |
| `POST /api/v1/recruiter/candidates/bulk-status` | `{interactionIds,status}`, 1–100 distinct IDs | `{updated,status}` atomic for the entire selection |
| `POST /api/v1/recruiter/candidates/:id/notes` | `{text}`, 1–2000 trimmed characters | 201 `{note}`. Refetch detail for its persisted ID. |

Use `candidate.id` as the interaction ID in `Pipeline.jsx`, `LiveDashboard.jsx`, `Candidate.jsx` and `CandidatePanel.jsx`. Deep links must load the detail directly even when the list is empty. The candidate summary is also the payload of both interaction events. Example with a hidden grade, abbreviated profile and a snapshot of the job match

```json
{
  "id": "507f1f77bcf86cd799439011",
  "fairId": "507f1f77bcf86cd799439012",
  "status": "pending",
  "jobId": "507f1f77bcf86cd799439013",
  "jobTitle": "Web Developer",
  "sharedAt": "2026-12-12T07:00:00.000Z",
  "score": 80,
  "scoreBreakdown": { "skills": 100, "cgpa": null, "fyp": 67, "certs": 33 },
  "weightsSnapshot": { "skills": 40, "cgpa": 20, "fyp": 25, "certs": 15 },
  "matchedSkills": ["React", "Node.js"],
  "missingSkills": [],
  "profile": { "name": "Sample Student", "department": "BSCS", "skills": ["React", "Node.js"] }
}
```

- Read name, department, batch, semester, skills, certifications, bio, fyp and permitted links and cgpa from `profile`. Do not join a global student array. Never display or export phone, roll number, student account ID, email or private resume metadata. Omitted links and grade stay hidden. Render zero as zero. Hide a null CGPA breakdown. The overall score can still include a hidden grade. Display the server notice without altering its meaning.
- Replace the entire summary on updates. Clear the detail cache separately as summary events omit notes and history. Detail history entries contain status and at. Notes have text, by and at. Avoid displaying a guessed author. Use stored score, matchedSkills, missingSkills, weightsSnapshot and jobTitle. No match can have jobId null and score 0. Scores never trigger hiring decisions.
- Use `sort=score` or `sort=recent`. Send `skills=React,Node.js` as one comma-separated string for an exact all-skills match. Search `q` covers name, job title and skills. Send the selected fairId explicitly to scope a list. No fairId means all eligible shares for the company. Reset page and selection when filters change. Unsupported filters such as minCgpa must never be sent. If retained as local filters, label their limited scope and exclude hidden grades when a minimum is selected.
- Open a pending candidate with one guarded PATCH to reviewed. Handle duplicate opens by reloading on conflict. Allowed direct transitions are pending → reviewed, shortlisted or rejected, reviewed → shortlisted or rejected, shortlisted → rejected, and rejected → reviewed. Map **Skip** to `rejected` and **Undo skip** to `reviewed`. Do not issue a generic transition back to a previous state. Bulk operations require every selected row to be eligible.
- The additional pipeline stages are `interview_invited`, `interview_scheduled` and `interview_completed`. Only interview actions can set them. For CSV export page through authorized filtered results, deduplicate by interaction ID, and refresh privacy first. There is no backend CSV endpoint.

## Interviews

### Phase 6 · One shared workflow for both roles

Use `src/pages/recruiter/Interviews.jsx`, `ScheduleModal.jsx`, `CandidatePanel.jsx` and `src/pages/student/Interviews.jsx`. Keep interaction ID, interview ID and slot ID separate. Only a shortlisted candidate can receive a new offer, direct booking or immediate completed interview.

| Method and endpoint | Request | Result |
| --- | --- | --- |
| `GET /api/v1/recruiter/interviews/slots` | Optional fairId, available=true | `{slots}` for the assigned stall |
| `POST /api/v1/recruiter/interviews/slots` | `{startsAt,fairId?,location?}` | 201 `{slot}` |
| `PATCH /api/v1/recruiter/interviews/slots/:id` | startsAt or location or both | `{slot}` |
| `DELETE /api/v1/recruiter/interviews/slots/:id` | No body | `{slot}` removed |
| `POST /api/v1/recruiter/interviews/invite` | `{interactionId,slotIds,mode?,message?}` | 201 `{id,status:"invited"}` |
| `POST /api/v1/recruiter/interviews/schedule` | `{interactionId,slotId,mode?,message?}` | 201 `{id,status:"scheduled"}` |
| `POST /api/v1/recruiter/interviews/now` | `{interactionId,mode?,message?,notes?,outcome?}` | 201 `{id,status:"completed"}`, live fair only |
| `GET /api/v1/recruiter/interviews` | Optional fairId, status, page, limit | `{interviews,page,limit}` |
| `GET /api/v1/recruiter/interviews/:id` | Interview ID | `{interview}` |
| `PATCH /api/v1/recruiter/interviews/:id` | Recruiter action below | `{id,status}` |
| `GET /api/v1/students/interviews` | Optional fairId, status, page, limit | `{interviews,page,limit}` for current student |
| `GET /api/v1/students/interviews/:id` | Interview ID | `{interview}` with offered slots |
| `PATCH /api/v1/students/interviews/:id` | Student action below | `{id,status}` |

| Actor and intent | Exact PATCH body shape | UI behavior |
| --- | --- | --- |
| Recruiter schedules an existing invite or reschedules | `{action:"schedule",slotId}` | Replace the old booking, clear the proposal and reload slots. |
| Recruiter cancels | `{action:"cancel"}` | Closed as cancelled, candidate returns to shortlisted. |
| Recruiter completes | `{action:"complete",notes?,outcome?}` | Only scheduled interviews whose start has passed. |
| Student accepts | `{action:"accept",slotId}` | Choose one available offered slot on an invited interview. |
| Student proposes a different time | `{action:"propose",proposal}` | Text of 1–500 characters. The current interview status remains unchanged. |
| Student declines | `{action:"decline"}` | Closed as declined, release any booking and return to shortlisted. |

A slot lasts 15 minutes, starts on a quarter-hour boundary in the future, and must fit entirely in the applicable upcoming or live fair. Send ISO timestamps with a timezone, for example `2030-03-01T10:15:00+05:00`. Use the selected date plus the fair's local time (Asia/Karachi), not today's date or a bare HH:mm. Display server dates with `Intl.DateTimeFormat`. Validate location up to 80 characters. Omit optional blank location for the server default.

Offer 1–3 distinct open slot IDs at the same fair. Open offers can overlap. A booking commits only once. Never remove or edit a slot with `offers > 0` or a non-null interviewId. On 409, reload the board and availability before retry. Disable submit while pending. Mode is `in-person` or `online`. Message is at most 1000 characters, private notes 2000, outcome 200. There is no meeting-link field.

Lists and details use `_id`. Creation and action responses use `id`. The interview includes fairId, companyId, interactionId, status, mode, message, proposal, createdAt, slots and any selected slotId and startsAt. Each embedded slot includes `_id`, startsAt, location and available. Recruiter reads can include candidate name, notes and outcome. Student reads omit these private evaluation fields. A proposal has no separate status. Filter by invited, scheduled, completed, declined, cancelled or upcoming (invited plus scheduled). Refresh student interviews on relevant inbox events and after every response. Company events go only to recruiters.

## Insights

### Phase 7 · Render server statistics

All four reads accept an optional `fairId`. Without it, the backend prefers the live fair, then the earliest upcoming fair, then the latest ended fair. Read fair `_id`, name, venue, startsAt, endsAt, status and weights. The server returns no prototype `companyIds`, date string or prejoined student store. Handle a null fair or stall before dereferencing it.

| Method and endpoint | Screen | Fields to render |
| --- | --- | --- |
| `GET /api/v1/recruiter/dashboard` | `Overview.jsx` and shell | fair, stall, jobs.active, jobs.paused, candidates.total and stage counts, interviews, numeric slots, recent, top, profile.checks, profile.percent |
| `GET /api/v1/recruiter/live` | `LiveDashboard.jsx` | fair, mode, total, leaderboard, recent, heatmap, byDepartment |
| `GET /api/v1/recruiter/pool` | `PoolStats.jsx` | total, potentialMatches, byDepartment, cgpaBands, skills, certifications |
| `GET /api/v1/recruiter/analytics` | `Analytics.jsx` | fair, byDepartment, daily, hourly, byStatus, funnel, skills, distribution, jobs, interviews |

- Dashboard top is at most five. Recent is at most ten. The dashboard's `slots` is a count. Fetch slot records from the slot endpoint. The profile checklist covers industry, city, website, about, size and perks. A missing stall should offer status guidance.
- Live mode can be `ended` even if `fair.status` is still live and its time window has elapsed. Treat mode as authoritative. Show a locked state for pre-live 403. On close reload the frozen leaderboard once, then ignore later pipeline mutations for that board. Continue honoring visibility changes. Heatmap entries are `{name,count,percent}`. The leaderboard is capped at 100. Use the full candidate endpoint for pagination.
- Groups use `{name,count}`. Map count to the chart's numeric data key. The pool hides groups smaller than five and returns null for positive totals below five. Label null as suppressed, retain actual zero, and never fabricate samples. Potential matches count best scores of at least 70. Grade bands include disclosed grades only.
- Analytics daily/hourly rows are `{start,count}` using Asia/Karachi buckets. Score ranges start at 0, 40, 60 and 80 with `{min,count}`. `byStatus` counts current stages. `funnel` counts unique stages ever reached per candidate. `jobs` contains jobId, title, shares, average and shortlisted. Handle null jobId. Interview statistics include invited, scheduled, completed, declined, cancelled and upcoming.
- There is no recruiter fair directory endpoint. Default to dashboard.fair and use legitimately known historical fair IDs from authorized records if available. Do not call admin routes as a recruiter.

## Team and notifications

Use `Team.jsx`, each role's `Notifications.jsx`, `DashboardShell.jsx` and `NotificationBell.jsx`. Replace `useNotifications(to)` filtering over the demo store with an authenticated inbox, scoped to the active account. Preserve unrelated shells that have no live API.

| Method and endpoint | Request | Result |
| --- | --- | --- |
| `GET /api/v1/recruiter/team` | None | `{members}` with _id, name, title, email, status and emailVerified |
| `GET /api/v1/recruiter/team/invitations` | None | `{invitations}` with _id, name, email, invitedBy, createdAt, expiresAt, usedAt and possible failedAt |
| `POST /api/v1/recruiter/team/invite` | `{name,email}` | 201 `{id,name,email,expiresAt}` |
| `GET /api/v1/recruiter/notifications` | page, limit optional | Inbox |
| `PATCH /api/v1/recruiter/notifications/:id/read` | `{}` | `{updated}` |
| `PATCH /api/v1/recruiter/notifications/read-all` | `{}` | `{updated}` |
| `GET /api/v1/students/notifications` | page, limit optional | Inbox |
| `PATCH /api/v1/students/notifications/:id/read` | `{}` | `{updated}` |
| `PATCH /api/v1/students/notifications/read-all` | `{}` | `{updated}` |
| `GET /api/v1/admin/notifications` | page, limit optional | Inbox |
| `PATCH /api/v1/admin/notifications/:id/read` | `{}` | `{updated}` |
| `PATCH /api/v1/admin/notifications/read-all` | `{}` | `{updated}` |

Invites are limited to 20 per recruiter per hour. Derive invite state from usedAt, failedAt and expiresAt. Show pending invites separately from actual members. Reject duplicate accounts or active invitations with useful 409 feedback. A 502 delivery failure permits another invitation attempt. Never generate an invite token in the frontend. Use the public acceptance route in Phase 2.

An inbox is `{notifications,unread,page,limit}`. Each row has `_id,kind,message,resourceId,createdAt,readAt`. Use unread from the server. Marking a read item again can return updated 0. Map known kinds to internal routes, for example recruiter `candidate.shared` to the candidate panel and student `interview.invited` to the interviews page. Fall back to the inbox if the role lacks a target. Treat message as plain text. Do not assume a notification provides prototype fields such as to, title, link or read.

## Admin

### Phase 8 · Integrate university review, fairs and stalls

Only university `admin` can use these endpoints. In `AdminShell.jsx` enable the integrated guard for supported pages. Replace seeded badges and any unsafe `fair.name` or `fair.id` reads. Provide a useful landing screen from approved API data or redirect to a supported list. Keep unsupported screens gated. There is no admin socket namespace. Refresh after writes, on focus and on user request.

| Method and endpoint | Request | Result |
| --- | --- | --- |
| `GET /api/v1/admin/companies` | Optional status, q, page, limit | `{companies,total,page,limit}` |
| `GET /api/v1/admin/companies/:id` | Company ID | `{company,recruiters}` |
| `PATCH /api/v1/admin/companies/:id/approve` | `{}` | `{company}` approved |
| `PATCH /api/v1/admin/companies/:id/reject` | `{reason}`, trimmed length 5–1000 | `{company}` rejected |
| `GET /api/v1/admin/fairs` | Optional page, limit | `{fairs,page,limit}` |
| `POST /api/v1/admin/fairs` | `{name,venue,startsAt,endsAt,weights?}` | 201 `{fair}`, upcoming |
| `PATCH /api/v1/admin/fairs/:id/status` | `{status}` | `{fair}` |
| `GET /api/v1/admin/fairs/:id/stalls` | Optional page, limit, requested=true | `{stalls,page,limit}` |
| `POST /api/v1/admin/fairs/:id/stalls` | `{companyId,number,zone?}` | 201 `{stall:{id,number,qrStatus}}` |
| `POST /api/v1/admin/stalls/:id/qr` | `{}` | `{stall}` with active status |
| `DELETE /api/v1/admin/stalls/:id/qr` | No body | `{stall}` with revoked status |

- `Companies.jsx` can search company name or recruiter name/email. Filter by pending, approved, rejected or suspended. Only allow decisions on pending companies. A 409 means reload. Approval does not assign a stall or issue a QR.
- `Fairs.jsx`, `FairWizard.jsx` and `FairDetail.jsx` should use the paginated list. No single fair GET exists. Combine date and time into offset-aware timestamps. Ensure end follows start and is in the future. If supplied, weights must have all four nonnegative integer keys totaling 100, for example `{"skills":40,"cgpa":20,"fyp":25,"certs":15}`. Omit unsupported wizard fields. Transitions are upcoming → live within the fair window → ended → archived. Only one live fair per university.
- `Stalls.jsx` assigns one approved company per stall and one stall per company per fair. Use text for number. List results use `_id`. Issue a QR with the stall ID. Regeneration invalidates the old poster. Confirm before replacing or revoking it. Admin responses contain metadata. The poster URL is retrieved by the owning approved recruiter.
- Do not invent routes for student company search, historical student interaction details, gate check-in, recruiter resume access, team removal, company ownership transfer, changing a signed-in password, server notification preferences, admin user management, broad analytics or super-admin actions. Keep unsupported controls unavailable. Do not display a successful save for local-only toggles.

## Acceptance tests

### Phase 9 · Verify the implementation

Run `npm test` and `npm run build` in the frontend. Extend the existing Vitest, jsdom and Testing Library suites under `tests/`. Keep mocks there. Run with demo mode off and verify migrated flows still use real clients with it on. Exercise these cases independently of the seeded accounts.

| Area | Required checks |
| --- | --- |
| Auth and guards | Student and recruiter verification, refresh single-flight, application rejection and resubmission, denied roles, reload, logout-all, switching identities during in-flight work, redirects and protected deep links |
| HTTP | Method, exact path, body allowlist, query omissions, success shape, ID conversion, non-JSON failures, validation, cooldown, paging, cancellation, duplicate submits, missing fair or stall |
| Socket lifecycle | Correct namespaces, WebSocket-only, latest access token, no room selection, one connection per active provider, StrictMode cleanup, expiry, authorization failure, lost connection and resync during a snapshot |
| Consent | Malformed, foreign, expired and replaced QR, hidden fair, incomplete profile, preview only, double tap, missing ack, delayed ack, 409 and explicit retry. Never auto-share. |
| Candidate and interview | Redaction on replacement, stale detail cleared, selected fair isolation, frozen view, legal transitions, atomic bulk conflicts, correct IDs, expired slots, one winner on booking conflict and private notes absent from student UI |
| Other pages | Suppressed pool values, empty charts, admin review, QR request, failed or expired invite, notification idempotence and no raw credentials in test output or bundle |

### Two-browser test with the demo accounts

1. Start both projects. Sign into the recruiter profile. Confirm the company is approved. Open `/recruiter/qr` and copy the actual poster link, then leave `/recruiter/live` visible. Check WebSocket upgrade success and initial HTTP snapshot. Do not record the URL or socket auth frames.
2. In a separate browser profile sign in as the student. Confirm the profile is onboarded. Open the copied link. The student should see the server-provided company, fair, D-01 and privacy notice. Verify the recruiter receives **no candidate** from preview. Cancel and repeat preview.
3. Press Share once. Confirm a successful acknowledgement, exactly one new candidate in the correct company's live board without manual refresh, and a notification. Open the candidate panel, review, add a note and shortlist. Reload to verify persistence.
4. Create future slots if the seeded ones expired. Invite the shortlisted student. Check the student's inbox and interview view. Propose an alternate time, then accept an available offered slot. Verify the recruiter's interview and pipeline change, and that private company notes stay private.
5. Hide the student's CGPA. Check that the displayed grade disappears and its breakdown is null after resync. Hide the fair and verify the candidate vanishes from recruiter views. Restore privacy settings after the check. Reconnect and verify there are no duplicated rows. Sign out both sessions.

Use isolated fixtures for destructive or conflicting scenarios. Do not end the shared demo fair, expose passwords, send real invitations, or delete existing records during automated checks. Report which tests used mocks and which used a running backend. Include any deployment requirements or missing backend capabilities in the final implementation summary.
