# FairConnect recruiter API

## Setup and conventions

Install with `npm ci` and run `npm start` using the project's Node 22 target.
Set `MONGODB_URI`, `EMAIL_USER`, `EMAIL_PASS`, `FRONTEND_URL`, `ACCESS_TOKEN_KEY`,
`REFRESH_TOKEN_KEY` and `STALL_QR_KEY`. Use an HTTPS frontend origin, Gmail
credentials for Nodemailer, independent JWT secrets and a separate random
QR signing secret of at least 32 bytes. Rotating it invalidates existing
posters. Regenerate affected posters as an admin. Optional settings are `PORT`
(3000), `ACCESS_TOKEN_EXPIRE_TIME` (15m), `REFRESH_TOKEN_EXPIRE_TIME` (7d) and
`BCRYPT_SALT_ROUNDS` (12, integer 4–31).

Use a transaction-capable MongoDB deployment with support for `$dateTrunc`
and pipeline lookups (5.0+). Build the Mongoose indexes before opening traffic.
The original campus is `uol`. Public sign-up uses that server-side value.
Existing users without a university are treated as UOL accounts. Provision
an active, email-verified `admin` account separately. There is no public
admin sign-up. Only the university admin role can review companies and manage
fairs and stalls.

All new paths below start with `/api/v1`. Use JSON and the existing
`Authorization: Bearer <accessToken>` header except on the two public routes.
The backend reads the current user, status, verification, token version,
role, company and university from MongoDB. It rejects client ownership fields
on recruiter writes. Use 24-digit hexadecimal MongoDB IDs. All date responses
use ISO UTC. List parameters `page` and `limit` default to 1 and 25, with up
to 100 items where pagination is supported.

Success defaults to 200. Tables describe the contents of `data`. Failures
use `{statusCode, success:false, message}` on the new routes. Handle 400
(validation), 401 (authentication), 403 (ineligible), 404 (missing or outside
scope), 409 (conflicting state or uniqueness), 429 (rate limited), 502
(delivery) and 503 (QR configuration). The original `/auth` error handling
remains separate. Rate limits are per process, per hour, with `Retry-After`.
For multiple processes use a shared gateway limit and configure trusted proxies
for your deployment.

## Registration and review

`POST /api/v1/auth/register/recruiter` is public and limited to 10 per IP per
hour. Send all eight fields. Passwords require at least eight characters and
at most 72 UTF-8 bytes. Use a work email. The frontend's Gmail, Yahoo, Hotmail
and Outlook domains are blocked. A bare web domain becomes HTTPS.

```json
{
  "companyName": "Example Software",
  "industry": "Software Engineering",
  "city": "Lahore",
  "website": "example.org",
  "name": "Aisha Khan",
  "title": "Recruiting Lead",
  "email": "aisha@example.org",
  "password": "<chosen-password>"
}
```

The 201 response has no session or authentication cookie.

```json
{
  "statusCode": 201,
  "data": { "email": "aisha@example.org", "requiresVerification": true },
  "message": "Please verify your email.",
  "success": true
}
```

Emails are globally unique. Company names are unique per university after
Unicode NFKC normalization, trimming, whitespace collapse and lowercasing.
Existing companies add members by invitation only. Verification uses the
existing `POST /auth/verify-email` with `{token}` and `POST /auth/resend-verification-email`
with `{email}`. The verification link lasts 24 hours. A new link supersedes
older unused links after the 60-second cooldown. Registration commits before
delivery. On a delivery error use resend. After verification, `POST /auth/login`
and `GET /auth/me` expose recruiter `companyId` and `title`. Approval is separate.

| Method and path | Input | Result |
| --- | --- | --- |
| GET `/recruiter/company/status` | Verified recruiter | name, city, industry, website, status, rejectReason if any, submittedAt, canResubmit |
| POST `/recruiter/company/resubmit` | Original verified applicant sends companyName, industry, city, website after rejection | status becomes pending, original company and audit history retained |
| GET `/admin/companies` | Optional status, q (company or recruiter name/email), page, limit | companies, page, limit, total |
| GET `/admin/companies/:id` | Company ID | company, recruiters |
| PATCH `/admin/companies/:id/approve` | Empty object | reviewed company |
| PATCH `/admin/companies/:id/reject` | `{"reason":"Website is incomplete."}`, 5–1000 characters | reviewed company |

Only pending applications can be decided. Review stores the reviewer and
timestamp and writes audit and inbox records in the same transaction.
Approval creates no stall or QR. The status and resubmission routes are the
only recruiter routes accessible before approval. Rejected applicants see the
reason on the status screen. Suspended accounts cannot authenticate.

## Fair operations and poster access

| Method and path | Input | Result |
| --- | --- | --- |
| GET `/admin/fairs` | page, limit | fairs, page, limit |
| POST `/admin/fairs` | name, venue, startsAt, endsAt and optional weights | 201 fair, initially upcoming |
| PATCH `/admin/fairs/:id/status` | `{"status":"live"}` then ended then archived | fair, only one live fair per campus |
| POST `/admin/fairs/:id/stalls` | `{companyId,number,zone?}`, number is text | 201 stall with id, number, qrStatus |
| GET `/admin/fairs/:id/stalls` | page, limit, optional requested=true | stalls, including pending replacement requests |
| POST `/admin/stalls/:id/qr` | Empty | stall with active QR, replaces any previous code |
| DELETE `/admin/stalls/:id/qr` | Empty | stall with revoked QR |
| GET `/recruiter/stall` | Optional fairId | fair and own stall, including QR status |
| GET `/recruiter/stall/qr` | Optional fairId | url, number, expiresAt for the active poster |
| POST `/recruiter/stall/qr/regeneration-requests` | `{}` or `{fairId}` | 202 `{"status":"requested"}` and admin notification |

Use future ending times and include offsets, e.g. `2030-03-01T10:00:00+05:00`.
Only open a fair during its window. Admins explicitly close it and can then
open another fair. Current fair selection prefers live, then earliest upcoming,
then most recent ended. Admin assignment requires an approved company. Each
company has at most one stall per fair. A random nonce, HMAC-SHA256 and
a stored token digest let authorized recruiters retrieve a printable poster
without storing a plaintext code. Keep QR URLs out of logs and analytics.
Old codes fail after rotation. Recruiters cannot assign, issue or revoke.

## Company and jobs

All remaining recruiter paths require an approved company.

| Method and path | Input | Result |
| --- | --- | --- |
| GET or PATCH `/recruiter/company` | PATCH any of industry, city, website, size, color, perks, about | company |
| POST `/recruiter/jobs` | Job body below | 201 job |
| GET `/recruiter/jobs` | Optional status | jobs excluding archived records |
| GET or PATCH `/recruiter/jobs/:id` | PATCH any job fields | job |
| PATCH `/recruiter/jobs/:id/status` | `{"status":"paused"}` or active | job |
| DELETE `/recruiter/jobs/:id` | Empty | archived job, previous interactions retained |

About requires 40–5000 characters. Use a six-digit hex color starting with #,
a string array for perks, and a StallProfile size from 1–50, 50–200, 200–500,
500–1,000, 1,000–5,000 or 5,000+. A blank website clears the profile URL.

Example job request for `POST /api/v1/recruiter/jobs`

```json
{
  "title": "Web Developer",
  "type": "Full-time",
  "skills": ["JavaScript", "React"],
  "minCgpa": 2.5,
  "departments": ["BSCS", "BSSE"],
  "description": "Build and maintain React web applications.",
  "certifications": [],
  "capacity": 2,
  "location": "Lahore",
  "status": "active"
}
```

Type defaults to Full-time. Alternatives are Internship, Part-time and Trainee.
Status defaults to active. Location and certifications are optional. Supply
at least one skill and department (BSCS, BSSE, BSAI, BSIT or BSDS), numeric
CGPA from 0 to 4, integer capacity of at least 1, and a description with
30–10000 characters. Use the returned `job._id` for updates.

## Consent, matching and pipeline

Students need an active verified account, completed onboarding, visibility
for the fair, a valid current QR and an approved company at a live fair.
The poster route is `/c/:companyId/:fairId?t=...` on the frontend. Read `t`,
remove it from the address bar, and send it in the JSON body. The server
resolves the company and fair from the QR.

| Method and path | Input | Result |
| --- | --- | --- |
| POST `/students/shares/preview` | `{token}` | company, fair, number, showLinks, showCgpa, notice. Creates no share |
| POST `/students/shares/confirm` | `{token,consent:true}` after explicit confirmation | 201 interactionId and pending status |
| GET `/recruiter/candidates` | Optional fairId, jobId, status, department, skills (comma-separated exact names), q, sort (score or recent), page, limit | candidates, total, page, limit |
| GET `/recruiter/candidates/:id` | Interaction ID | candidate, including private notes and status history |
| PATCH `/recruiter/candidates/:id/status` | `{"status":"shortlisted"}` | updated IDs and status |
| POST `/recruiter/candidates/bulk-status` | `{interactionIds,status}`, 1–100 distinct IDs | updated IDs and status, all or nothing |
| POST `/recruiter/candidates/:id/notes` | `{"text":"Discuss the project demo."}` | 201 private note |

A student may share once per company per fair. The highest scoring active job
wins. No active jobs gives a score of zero and no job. Defaults are
`{"skills":40,"cgpa":20,"fyp":25,"certs":15}`. Optional fair weights are
nonnegative integers totaling 100. Scores use normalized skills, capped
CGPA relative to the job minimum, FYP keyword overlap and certification
matches. Scores stop at 99 and never make decisions. Snapshots preserve the
job title, weights, score, profile and component breakdown across job edits.

Display the preview notice **before consent**. A hidden CGPA still influences
the total under architecture decision D15. Its breakdown is null and the
grade is omitted. This can permit approximate inference. Links are omitted
when hidden. Later privacy restrictions are checked on reads. Hidden fairs
exclude shares from recruiter results. Profiles omit student IDs, contact
fields, roll numbers and resume metadata. Examples of candidate fields are
`id` (interaction), `profile.name`, `profile.skills`, `jobTitle`, `score`,
`scoreBreakdown`, `matchedSkills`, `missingSkills` and `sharedAt`.

Mark pending as reviewed on panel open with PATCH. Pending or reviewed can
be shortlisted. Skip maps to `rejected` from pending, reviewed or shortlisted.
Undo skip returns to reviewed. Interview states require interview actions.
Notes and evaluations are private to the company.

## Interviews

Use 15-minute slots on quarter-hour boundaries, ISO timestamps with an offset,
within the fair window. An offer leaves slots available to others. A booking
claims one slot atomically. A 409 means refresh availability and choose again.
Open offers lock slot edits. There is one open interview per interaction.
Only shortlisted candidates can receive new interviews.

| Method and path | Input | Result |
| --- | --- | --- |
| GET `/recruiter/interviews/slots` | Optional fairId, available=true | slots |
| POST `/recruiter/interviews/slots` | startsAt, optional location and fairId | 201 slot |
| PATCH or DELETE `/recruiter/interviews/slots/:id` | PATCH startsAt or location. DELETE empty | changed or deleted slot |
| POST `/recruiter/interviews/invite` | interactionId, slotIds (1–3), optional mode, message | 201 id and invited status |
| POST `/recruiter/interviews/schedule` | interactionId, slotId, optional mode, message | 201 id and scheduled status |
| POST `/recruiter/interviews/now` | interactionId, optional mode, message, outcome, notes | 201 completed walk-in interview during live fair |
| GET `/recruiter/interviews` or `/students/interviews` | Optional fairId, page, limit, status | interviews, page, limit |
| GET `/recruiter/interviews/:id` or `/students/interviews/:id` | Interview ID | interview with slots, student view omits notes and outcome |
| PATCH `/recruiter/interviews/:id` | action schedule with slotId, cancel, or complete with optional notes and outcome | id and status |
| PATCH `/students/interviews/:id` | action accept with slotId, propose with proposal text, or decline | id and status |

Modes are `in-person` (default) or `online`. Filter by invited, scheduled,
completed, cancelled, declined or upcoming (invited and scheduled).
A proposal remains attached to the open interview until rescheduled.
Declines and cancellations release bookings and restore shortlisted. A
scheduled interview can be completed once its start time arrives.

Example acceptance body and successful response

```json
{"action":"accept","slotId":"507f1f77bcf86cd799439011"}
```
```json
{"statusCode":200,"success":true,"message":"Success","data":{"id":"507f1f77bcf86cd799439012","status":"scheduled"}}
```

## Insights

These GET routes accept an optional `fairId`. All are scoped to the authenticated
company except for the campus-wide anonymous pool.

| Path | Result |
| --- | --- |
| `/recruiter/dashboard` | fair, stall, jobs by active/paused, candidates by stage and total, interviews, slots, recent shares, top five, profile completion |
| `/recruiter/live` | mode, leaderboard (top 100), recent 10, total, heatmap, byDepartment. Locked before live. Ended view freezes status history at closing while respecting privacy |
| `/recruiter/pool` | total, potentialMatches (best score ≥70), byDepartment, disclosed cgpaBands, skills, certifications. Positive totals below five are null and categories below five omitted |
| `/recruiter/analytics` | daily, hourly, byStatus, cumulative funnel, byDepartment, skills, score distribution (lower bounds 0/40/60/80), job performance and interview counts |

The pool streams eligible, onboarded, verified students, excluding inactive
accounts and hidden fairs. Time buckets use Asia/Karachi. The frontend may
export authorized pages as CSV. Escape spreadsheet formulas and respect
omitted private fields.

## Team and notifications

| Method and path | Input | Result |
| --- | --- | --- |
| GET `/recruiter/team` | None | members |
| GET `/recruiter/team/invitations` | None | invitations with expiresAt, usedAt and failedAt |
| POST `/recruiter/team/invite` | `{"name":"Ali Khan","email":"ali@example.org"}` | 201 id, name, email, expiresAt |
| POST `/auth/invites/accept` | Public, token, password, optional name and title | 201 `{"status":"account_created"}` |
| GET `/notifications` under each role prefix | page, limit | notifications, page, limit, unread |
| PATCH `/notifications/:id/read` under each role prefix | Empty | updated count |
| PATCH `/notifications/read-all` under each role prefix | Empty | updated count |

Role prefixes are `/recruiter`, `/students` and `/admin`. Read state is per
account. Company events are delivered to the active recruiters at the time.
Invitation limits are 20 per recruiter per hour and 15 accept attempts per IP
per hour. An approved teammate can invite a new work email. Acceptance proves
mailbox control, sets the new verified recruiter's company from the invitation,
and leaves ownership unchanged. Links use `/accept-recruiter-invite?token=...`,
expire after 72 hours, and work once. The user signs in separately.


## Live scanning and recruiter updates over Socket.IO

Install `socket.io-client@4` in the frontend. Use the backend origin with
the default `/socket.io/` transport path and WebSocket upgrades enabled on
the reverse proxy or Vite proxy. The server accepts WebSocket transport only.
Use TLS in production. The browser Origin must match `FRONTEND_URL`. Supply
the access JWT through `auth.token`, never a URL parameter. Each connection
uses the current database role, account status, verified email and token
version. The server assigns all rooms. No client join request is supported.

MongoDB must allow the application account to watch changes in its application
database (database-wide `changeStream` and `find` privileges on a replica set
or sharded cluster). Each backend process watches committed changes and pushes
events to its local connections. A rolled-back operation produces no change event.
Keep the HTTP snapshot for initial loading and reconnect recovery. There is
no dashboard polling interval.

### Student QR flow

Connect a student to the `/student` namespace. The JWT identifies the student.
The QR token identifies the current stall. The client never supplies a student,
fair, room or company ID. Use an acknowledgement for each command. Commands
without acknowledgements are ignored. Each socket allows 60 commands per minute.

```js
import { io } from "socket.io-client";

const scanner = io(API_ORIGIN + "/student", {
  transports: ["websocket"],
  auth: done => done({ token: getAccessToken() }),
});

async function previewScan(qrToken) {
  if (!scanner.connected) throw new Error("Scanner disconnected");
  return scanner.timeout(8000).emitWithAck("share.preview", { token: qrToken });
}

// Call only from the student's explicit Share button after displaying the preview.
async function confirmShare(qrToken) {
  if (!scanner.connected) throw new Error("Scanner disconnected");
  return scanner.timeout(8000).emitWithAck("share.confirm", {
    token: qrToken, consent: true,
  });
}
```

Read `qrToken` from the poster's `t` value. Discard it after the operation.
`share.preview` returns the same company, fair, number, privacy and scoring
notice as the preview endpoint. It never creates a candidate. `share.confirm`
rechecks the QR, fair, approval, onboarding and visibility before committing.
The acknowledgement uses the standard response envelope. Example success

```json
{"statusCode":201,"success":true,"message":"Success","data":{"interactionId":"507f1f77bcf86cd799439012","status":"pending"}}
```

Check `success` on every acknowledgement. A repeat confirmation returns 409.
A timeout can mean the response was lost after commit. Show an uncertain
state and let the user retry explicitly. The unique share index prevents
duplicate interactions. The existing HTTP endpoints share the same service.

### Recruiter dashboard

Approved recruiters connect to the default namespace. Subscribe before
connecting, apply records by interaction ID, and filter on the selected fair.
Replace each record when merging changes so newly hidden fields disappear.
Queue incoming changes while loading a snapshot and apply them after it loads.

```js
const dashboard = io(API_ORIGIN, {
  autoConnect: false,
  transports: ["websocket"],
  auth: done => done({ token: getAccessToken() }),
});

dashboard.on("connect", loadSnapshot);
dashboard.on("sync.required", loadSnapshot);
dashboard.on("interaction.created", upsertCandidate);
dashboard.on("interaction.updated", upsertCandidate);
dashboard.on("candidates.changed", clearAndReloadCandidates);
dashboard.on("fair.status_changed", updateFair);
dashboard.connect();
```

Use the application's authenticated HTTP client for `loadSnapshot`. The
callback names above represent frontend handlers. Upsert events can arrive
before the initiating student's acknowledgement. Events are current views,
so rapid changes may coalesce. Use the candidate history for the full sequence.

| Server event | Audience and action |
| --- | --- |
| `interaction.created`, `interaction.updated` | Own approved company only. Same privacy-filtered candidate as GET /recruiter/candidates, including match score, job, status and profile. No notes or contact fields |
| `candidates.changed` | A shared student's profile or visibility changed. Clear cached data for the specified fair and load authorized results again |
| `interview.updated` | Company receives id, fairId, interactionId and status for a visible interaction |
| `slot.updated`, `stall.updated`, `job.updated`, `company.updated` | Company receives the affected ID on insert or update. Reload relevant details. Apply successful deletes locally |
| `notification.created`, `notification.read` | Recipient only. Reload inbox for the changed notification ID |
| `fair.status_changed` | Authenticated campus connections receive fairId and status. On close fetch the frozen board and stop applying live pipeline changes to it |
| `session.revoked` | Server disconnects the socket. For TOKEN_EXPIRED refresh credentials and reconnect. For ACCESS_CHANGED recheck the session and permissions first |
| `sync.interrupted`, `sync.required` | Mark data stale while the change stream recovers. Reload active views when restored |

Handle `connect_error` with `UNAUTHORIZED` by checking the session before
reconnecting. `LIVE_UNAVAILABLE` means the change stream is unavailable.
Disconnect on logout and remove listeners on unmount. Resynchronize after
each reconnect. Never replay a confirmation automatically.

## Frontend rollout

1. In `src/lib/authApi.js` replace the demo registerRecruiter call with the
   existing registration request helper targeting `/api/v1/auth/register/recruiter`.
   Accept both student and recruiter verification responses. Keep credentials
   and raw tokens out of Redux history and logs.
2. Reuse `src/lib/http.js`, Bearer access tokens, credentialed refresh and
   session restoration. Make sure the Vite proxy includes `/api/v1`. Route
   recruiter sessions through company/status before fetching protected data.
3. Replace demo store reads with the endpoints above. Normalize returned
   `_id` fields for components that expect `id`. Candidate IDs are interaction
   IDs. Use the nested profile directly. Send only writable fields, convert
   job number inputs to numbers, and convert fair-local times to ISO dates.
4. Render the poster from the returned URL. Add the invitation acceptance
   screen. Use the socket flows above for QR preview, explicit confirmation
   and live recruiter updates. Show explicit empty and failure states.

## Implementation files

| Directory | New files |
| --- | --- |
| controllers/companyController | registration.js, review.js, stalls.js |
| controllers/recruiterController | candidates.js, insights.js, interviews.js, jobs.js, notifications.js, pool.js, slots.js, team.js |
| controllers/studentController | share.js |
| middlewares | api.js, requireApprovedCompany.js |
| models | AuditLog.js, Company.js, CompanyInvitation.js, Fair.js, Interaction.js, Interview.js, InterviewSlot.js, Job.js, Notification.js, Stall.js |
| routes | companyRoutes.js, fairConnectRoutes.js, interviewRoutes.js, notificationRoutes.js, recruiterRoutes.js, shareRoutes.js |
| realtime | recruiterSockets.js, studentScan.js, watchRecruiterChanges.js |
| services | accounts.js, candidates.js, fairs.js, interviews.js, matchingService.js, notifications.js, shareProfile.js |
| tests | recruiter.test.js, replica.js, realtime.test.js |
| utils | respond.js |
| validators | recruiter.js |
| docs | RECRUITER_API.md |

Existing changes cover the route mounts in `index.js`, the relationships in
`models/User.js`, public recruiter fields in `utils/authTokens.js` and
`controllers/authcontroller/logincontroller.js`, verification and resend in
`controllers/authcontroller/emailverificationcontroller.js` and
`controllers/authcontroller/resendEmail.js`, email rendering in
`utils/verficationEmailTemplate.js`, and the endpoint index in `README.md`.
The package manifest and lockfile add `socket.io` for the server and `socket.io-client` for integration tests.

## Storage and verification

- `User.companyId` points to `Company`. Its immutable ownerId points at the
  original recruiter. `AuditLog` records review and stall actions. Notifications
  reference the recipient and affected resource.
- `Job` belongs to a company and is archived using deletedAt. `Stall` links
  a company and fair. `Interaction` uniquely links a fair, company and Student.
  `Interview` references an interaction, student and slots. Unique indexes
  guard slot times and scheduled student times. `CompanyInvitation` has unique
  company/email and token digest indexes. Invite and verification tokens
  are stored as SHA-256 hashes.
- `tests/recruiter.test.js` and `tests/replica.js` exercise the HTTP and database
  workflows. Set `TEST_MONGOD` to a local mongod executable or use the default
  Windows MongoDB 8.0 install. The tests start a temporary loopback-only
  replica set and mock Nodemailer. They never use the application database.
  Without a local binary the integration tests skip. Separately validate
  Gmail delivery, browser cookies over HTTPS, QR printing and frontend
  integration in a controlled staging environment.
