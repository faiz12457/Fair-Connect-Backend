# Task: Implement Complete Recruiter-Side Backend for FairConnect

You are working on the existing **Fair-Connect-Backend** repository.

Frontend repository:
https://github.com/faiz12457/Fair-Connect-Frontend

Backend repository:
https://github.com/faiz12457/Fair-Connect-Backend

Your task is to implement the complete recruiter-side backend functionality based on the existing frontend implementation and its backend architecture documentation.

This is an extension of the existing backend, NOT a new backend project.

## 1. Mandatory Repository Inspection

Before writing code, thoroughly inspect:

### Backend
- `AGENTS.md`
- `README.md`
- `package.json`
- `index.js`
- `models/`
- `routes/`
- `controllers/`
- `middlewares/`
- `utils/`
- `config/`
- Existing authentication and student implementations.
- Existing tests.

### Frontend
Read the following files from Fair-Connect-Frontend:

- `CLAUDE.md`
- `docs/BACKEND_ARCHITECTURE.md`
- `src/data/seed.js`
- `src/store/store.js`
- `src/lib/authApi.js`
- `src/pages/recruiter/common.js`
- `src/pages/recruiter/RecruiterShell.jsx`
- `src/pages/recruiter/Overview.jsx`
- `src/pages/recruiter/StallProfile.jsx`
- `src/pages/recruiter/StallQR.jsx`
- `src/pages/recruiter/Jobs.jsx`
- `src/pages/recruiter/JobEditor.jsx`
- `src/pages/recruiter/PoolStats.jsx`
- `src/pages/recruiter/LiveDashboard.jsx`
- `src/pages/recruiter/CandidatePanel.jsx`
- `src/pages/recruiter/Pipeline.jsx`
- `src/pages/recruiter/Interviews.jsx`
- `src/pages/recruiter/Team.jsx`
- `src/pages/recruiter/Analytics.jsx`
- `src/pages/recruiter/Settings.jsx`
- `src/pages/public/RegisterRecruiter.jsx`
- `src/lib/schemas.js`
- `src/lib/match.js`

Do not implement functionality based on assumptions when the actual frontend already defines its behavior.

## 2. Existing Technology Stack

Preserve the existing backend stack:

- Node.js 22
- Express 5
- MongoDB Atlas
- Mongoose
- JWT authentication
- bcrypt password hashing
- Nodemailer
- ES Modules
- Existing middleware and response utilities

Important rules:

- Do NOT introduce Firebase or Supabase.
- Do NOT replace JWT authentication.
- Do NOT migrate the project to TypeScript.
- Do NOT introduce Redux or frontend dependencies into the backend.
- Do NOT unnecessarily restructure existing working code.
- Reuse existing `ApiError`, `ApiResponse`, `asyncHandler`, `authMiddleware`, and `roleMiddleware`.

The backend is a modular monolith.

## 3. Recruiter Registration and Company Management

Implement public recruiter registration.

The frontend registration form currently provides:

Company information:
- companyName
- industry
- city
- website

Recruiter information:
- name
- title
- email
- password

Create:

### Company Model

Suggested fields:

- universityId
- name
- normalizedName
- industry
- city
- website
- about
- size
- brand/color metadata
- perks
- status
- rejectReason
- submittedAt
- reviewedAt
- reviewedBy

Company statuses:

- pending
- approved
- rejected
- suspended

### User Model Changes

Extend the existing User model with the necessary recruiter relationship:

- companyId
- title

Maintain existing student-related fields and references.

Do not break existing student registration, authentication, or profile functionality.

### Recruiter Registration Endpoint

Implement:

`POST /api/v1/auth/register/recruiter`

Requirements:

1. Validate every required field.
2. Normalize email and company name.
3. Validate website URLs.
4. Validate password length.
5. Hash passwords using existing bcrypt configuration.
6. Create recruiter and company records.
7. Set recruiter role to `recruiter` on the server.
8. Set company status to `pending`.
9. Require email verification.
10. Generate a cryptographically secure verification token.
11. Store only its SHA-256 hash.
12. Send verification email using existing Nodemailer configuration.
13. Never create an authenticated session before verification.

Company registration policy must follow the project owner's confirmed decisions. Do not silently invent duplicate-company, multiple-recruiter, or rejection-resubmission rules. If these remain unconfirmed, ask before implementing those particular rules.

## 4. Company Approval Workflow

University Admins must be able to review company registrations.

Implement:

- GET pending companies
- GET company details
- Approve company
- Reject company with mandatory reason
- View approved companies
- View rejected companies

Requirements:

- Only active University Admin accounts can approve or reject companies.
- Recruiters cannot approve their own companies.
- Record reviewer ID and review timestamp.
- Create audit log entries.
- Notify the recruiter after approval or rejection.
- Prevent invalid status transitions.
- Do not automatically generate stall QR codes upon company approval.
- Approved companies become eligible for recruiter operations.

Rejected, pending, and suspended companies must not access protected recruiter functionality.

## 5. Recruiter Authorization and Company Isolation

Implement middleware or reusable authorization services.

Every recruiter request must:

1. Authenticate the JWT.
2. Load the current user from MongoDB.
3. Verify account status.
4. Verify email verification.
5. Verify recruiter role.
6. Load the recruiter's company.
7. Verify company approval.
8. Verify ownership of requested resources.

CRITICAL:

A recruiter must only access their own company's:

- Jobs
- Candidates
- Interactions
- Interviews
- Interview slots
- Stall information
- Team members
- Notifications
- Analytics

Never trust `companyId` supplied by the frontend.

Derive company ownership from the authenticated user.

A recruiter must not be able to access another company's candidate using a modified MongoDB ID or URL parameter.

## 6. Recruiter Dashboard and Overview

Implement:

`GET /api/v1/recruiter/dashboard`

Return real database statistics:

- Total active jobs
- Total paused jobs
- Total candidates
- Pending candidates
- Shortlisted candidates
- Rejected candidates
- Upcoming interviews
- Completed interviews
- Recent candidate activity
- Top matching candidates
- Current fair information
- Stall assignment and QR status
- Company profile completion information

Do not return hardcoded demo values.

## 7. Company Stall Profile

Implement:

- GET own company profile
- PATCH own company profile

Fields should match the existing StallProfile component.

Allow updating permitted information such as:

- About
- Industry
- Website
- City
- Company size
- Perks
- Brand information

Do not allow recruiters to change:

- Company approval status
- Reviewer information
- Company ownership
- University ID
- Administrative fields

Validate all input.

## 8. Job Management

Create a Job model.

Fields:

- universityId
- companyId
- title
- type
- skills[]
- minCgpa
- departments[]
- description
- certifications[]
- capacity
- location
- status
- createdAt
- updatedAt

Job statuses:

- active
- paused

Implement:

| Method | Endpoint | Purpose |
|---|---|---|
| POST | `/api/v1/recruiter/jobs` | Create job |
| GET | `/api/v1/recruiter/jobs` | List own jobs |
| GET | `/api/v1/recruiter/jobs/:id` | Get job details |
| PATCH | `/api/v1/recruiter/jobs/:id` | Update job |
| PATCH | `/api/v1/recruiter/jobs/:id/status` | Pause or activate |
| DELETE | `/api/v1/recruiter/jobs/:id` | Delete job |

Requirements:

- Validate using the existing frontend job schema as reference.
- A recruiter can only modify their own company's jobs.
- Do not accept companyId from request body as ownership proof.
- Prevent invalid job status values.
- Preserve historical candidate interaction records if a job is deleted. Prefer soft deletion or archival where appropriate.
- Validate departments, CGPA and capacity.
- Create suitable database indexes.

## 9. Student Pool Analytics

Implement:

`GET /api/v1/recruiter/pool`

Provide aggregate student-pool analytics:

- Department distribution
- CGPA distribution for students who disclose CGPA
- Most common skills
- Certifications distribution
- Student count by department
- Potential matching student counts

Important privacy rules:

- This endpoint must not expose individual student profiles.
- Do not expose phone numbers or roll numbers.
- Respect student privacy settings.
- Only include students eligible for the relevant fair.

## 10. QR and Stall Management

Recruiters must be able to view their assigned stall information.

Implement:

- GET assigned stall
- GET current stall QR information
- POST request QR regeneration

Do not allow recruiters to generate, assign, or revoke their own QR codes.

These administrative operations belong to the University Admin.

QR requirements:

- Use cryptographically secure random tokens.
- Store a hash of the QR token where appropriate.
- Validate QR status and fair status.
- Reject revoked or invalid QR codes.
- QR scans alone must not share a student profile.

A student must explicitly confirm profile sharing before creating a candidate interaction.

## 11. Candidate Interactions and AI Matching

This is one of the most important parts of FairConnect.

Create an Interaction model.

Suggested fields:

- universityId
- fairId
- companyId
- studentId
- jobId
- score
- scoreBreakdown
- matchedSkills[]
- missingSkills[]
- weightsSnapshot
- status
- history[]
- notes[]
- createdAt
- updatedAt

Candidate status lifecycle:

`pending → reviewed → shortlisted → interview_invited → interview_scheduled → interview_completed`

Alternative terminal status:

`rejected`

Follow the frontend's skip behavior and document how it is represented.

### Candidate visibility

Recruiters can only see students who explicitly shared their profiles with their company.

Never expose all student records to recruiters.

### Matching service

Use the existing frontend `src/lib/match.js` as a reference for matching logic.

Implement explainable matching using:

- Skills
- CGPA
- Final Year Project
- Certifications

Default weights:

- Skills: 40%
- CGPA: 20%
- FYP: 25%
- Certifications: 15%

The weights must be configurable through fair settings.

Requirements:

- Respect hidden CGPA.
- Respect hidden external links.
- Respect per-fair privacy restrictions.
- Store score breakdown and matching weights as snapshots.
- Do not automatically shortlist or reject candidates based on AI scores.
- AI matching is decision support only.

### Recruiter candidate endpoints

Implement:

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/api/v1/recruiter/candidates` | Paginated candidate list |
| GET | `/api/v1/recruiter/candidates/:id` | Candidate details |
| PATCH | `/api/v1/recruiter/candidates/:id/status` | Update pipeline status |
| POST | `/api/v1/recruiter/candidates/bulk-status` | Bulk status changes |
| POST | `/api/v1/recruiter/candidates/:id/notes` | Add private company note |

Support:

- Search
- Filtering by fair
- Filtering by status
- Filtering by department
- Filtering by skills
- Sorting by match score
- Pagination

Never return student phone numbers or roll numbers.

Candidate serializers must enforce privacy settings before sending responses.

## 12. Live Candidate Dashboard

Implement:

`GET /api/v1/recruiter/live`

Return:

- Ranked candidate leaderboard
- Recent candidate shares
- Match scores
- Matching skills
- Best-fit job
- Department distribution
- Skill heatmap information
- Candidate status

The dashboard must:

- Be unavailable before the fair goes live.
- Remain accessible in ended mode as a historical/frozen view.
- Show only explicitly shared profiles.
- Be isolated to the authenticated recruiter's company.

Use Socket.IO for real-time candidate updates if consistent with the architecture. Authenticate socket connections and authorize company rooms server-side. Never trust a client-supplied room name.

If real-time implementation requires additional infrastructure, provide a secure polling fallback.

## 13. Interview Management

Create Interview and InterviewSlot models.

Support:

- Creating interview slots
- Viewing available slots
- Inviting shortlisted candidates
- Offering multiple time slots
- Viewing upcoming interviews
- Viewing completed interviews
- Recording interview outcomes
- Handling student slot responses
- Handling alternate time proposals
- Handling declined invitations

Suggested endpoints:

| Method | Endpoint |
|---|---|
| GET | `/api/v1/recruiter/interviews` |
| POST | `/api/v1/recruiter/interviews/slots` |
| PATCH | `/api/v1/recruiter/interviews/slots/:id` |
| DELETE | `/api/v1/recruiter/interviews/slots/:id` |
| POST | `/api/v1/recruiter/interviews/invite` |
| GET | `/api/v1/recruiter/interviews/:id` |
| PATCH | `/api/v1/recruiter/interviews/:id` |

Requirements:

- Prevent double booking.
- Validate slot availability.
- Prevent interviews with candidates belonging to another company.
- Validate fair and interview time constraints.
- Keep student and recruiter interview states synchronized.
- Create notifications for relevant events.

## 14. Company Team Management

Implement company teammate invitations.

Endpoints:

- GET `/api/v1/recruiter/team`
- POST `/api/v1/recruiter/team/invite`
- GET `/api/v1/recruiter/team/invitations`

Requirements:

- Recruiters can only invite members into their own company.
- Use secure, expiring, single-use invitation tokens.
- Hash invitation tokens in the database.
- Send invitation emails through Nodemailer.
- Prevent duplicate active invitations.
- Never expose passwords or raw tokens.
- Ensure invited members receive the recruiter role and correct companyId.
- Do not allow an invited teammate to change company ownership.

Follow the existing frontend Team component and registration/invitation patterns.

## 15. Recruiter Notifications

Implement:

- GET own notifications
- PATCH mark notification as read
- PATCH mark all notifications as read

Generate notifications for:

- Company approval/rejection
- Stall assignment
- QR generation/revocation
- New candidate shares
- Candidate status changes
- Interview invitations
- Interview responses
- Team invitations

A recruiter must only read notifications belonging to their account or company.

## 16. Recruiter Analytics

Implement:

`GET /api/v1/recruiter/analytics`

Return real analytics:

- Candidate shares over time
- Candidate status funnel
- Top matching skills
- Department distribution
- Match score distribution
- Interview statistics
- Job performance
- Hourly fair activity

Support fair filtering.

Use MongoDB aggregation pipelines where appropriate.

Do not return fabricated analytics.

CSV export can be generated on the frontend from authorized, paginated API results. If a backend export endpoint is necessary, enforce the same privacy rules.

## 17. Database and Security Requirements

Create suitable Mongoose schemas and indexes.

Consider:

- Unique indexes
- Compound indexes
- Reference validation
- Atomic updates
- Transactions where multiple records must change together

Security requirements:

- Validate params, query strings and request bodies.
- Sanitize user input.
- Prevent NoSQL injection.
- Add rate limiting to public registration and invitation endpoints.
- Do not expose MongoDB internals or stack traces.
- Do not log passwords or raw tokens.
- Never trust frontend role or companyId.
- Enforce company ownership in every relevant service.
- Use safe serializers.
- Handle duplicate-key errors properly.
- Protect against race conditions in bookings and invitations.

## 18. Code Architecture

Follow the existing backend conventions.

Organize new functionality into clear modules, for example:

- `models/Company.js`
- `models/Job.js`
- `models/Interaction.js`
- `models/Interview.js`
- `models/InterviewSlot.js`
- `models/CompanyInvitation.js`

And:

- `routes/recruiterRoutes.js`
- `routes/companyRoutes.js`
- `controllers/recruiterController/`
- `controllers/companyController/`
- `services/recruiterService.js`
- `services/matchingService.js`
- `middlewares/requireApprovedCompany.js`

You may improve this structure if the existing repository architecture supports a better approach.

Keep business logic out of route files.

Do not duplicate authentication or authorization logic.

## 19. Testing

Add automated tests using the existing Node.js test runner.

Test at least:

### Registration
- Successful recruiter registration
- Invalid input
- Duplicate email
- Duplicate normalized company name, if that policy is confirmed
- Verification required
- Invalid verification token

### Authorization
- Missing JWT
- Invalid JWT
- Student accessing recruiter routes
- Unverified recruiter
- Pending company
- Rejected company
- Suspended company
- Approved recruiter
- Cross-company resource access

### Jobs
- Create job
- Edit job
- Pause and activate
- Delete/archive
- Access another company's job

### Candidates
- Only explicitly shared profiles are visible
- Candidate ownership checks
- Privacy filtering
- Status transitions
- Bulk status updates
- Candidate notes

### Interviews
- Slot creation
- Double-booking prevention
- Valid invitations
- Unauthorized candidate access

### Team
- Invite teammate
- Duplicate invitation
- Expired invitation
- Cross-company invitation access

Run:

`npm test`

Also run syntax checks on all new JavaScript files.

Do not describe mocked tests as real MongoDB integration tests.

## 20. Implementation Strategy

Work in phases.

**Phase 1 — Foundation**
- Company model
- User relationship changes
- Recruiter registration
- Email verification integration
- Company approval workflow
- Recruiter authorization middleware

**Phase 2 — Company and Jobs**
- Company profile
- Job CRUD
- Stall and QR read/request functionality

**Phase 3 — Candidates and Matching**
- Interaction model
- Matching service
- Candidate visibility
- Candidate profile serializer
- Pipeline management
- Bulk actions
- Candidate notes

**Phase 4 — Interviews**
- Interview slots
- Invitations
- Booking
- Student responses
- Notifications

**Phase 5 — Dashboard and Insights**
- Overview dashboard
- Live dashboard
- Pool analytics
- Recruiter analytics

**Phase 6 — Team and Finalization**
- Team invitations
- Notifications
- Security review
- Automated tests
- Documentation

Do not attempt to implement everything in one giant controller.

Complete each phase with working code and tests before moving to the next.

## 21. Critical Instructions

1. Read the existing code before modifying it.
2. Do not overwrite working student functionality.
3. Do not break existing JWT authentication.
4. Do not use mock data in production endpoints.
5. Do not trust client-supplied ownership information.
6. Do not expose private student information.
7. Do not generate QR codes from recruiter endpoints.
8. Do not automatically shortlist candidates using AI.
9. Do not create duplicate models or middleware when an existing equivalent exists.
10. Do not leave TODOs or placeholder controllers for implemented features.
11. Update README documentation with all implemented endpoints.
12. Provide request and response examples.
13. Keep `.env` secrets out of source control.
14. Preserve existing project naming and ES module conventions.

## 22. Final Deliverables

When implementation is complete, provide:

1. Summary of all implemented recruiter functionality.
2. New files created.
3. Existing files modified.
4. MongoDB schemas and relationships.
5. Complete API endpoint documentation.
6. Authentication and authorization rules.
7. Environment variables required.
8. Test results.
9. Remaining limitations or external dependencies.
10. Instructions for connecting the frontend to these endpoints.

The final objective is to make the existing FairConnect recruiter frontend fully functional using real MongoDB data and secure backend APIs.

Start by inspecting both repositories and producing a concise implementation plan. Then implement the phases in order. Do not rewrite the entire backend.