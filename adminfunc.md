# FairConnect — Complete Admin-Side Backend Implementation Prompt

You are working on **FairConnect**, a university career-fair management platform built using the MERN stack.

Your task is to inspect the existing frontend and backend repositories, understand the current architecture, and implement the complete **Admin-side backend functionality**, integrating it with the existing frontend.

The implementation must be compatible with the existing Student and Recruiter systems.

# 1. Repository Links

You MUST inspect both repositories before making any changes.

### Frontend Repository

https://github.com/faiz12457/Fair-Connect-Frontend

### Backend Repository

https://github.com/faiz12457/Fair-Connect-Backend

Both repositories are important. The frontend contains the actual admin UI, forms, components, workflows, and expected data structures. The backend contains the existing authentication, database models, routes, controllers, and business logic.

Do not implement features based on assumptions when their actual frontend implementation can be inspected.

# 2. Mandatory Repository Inspection

Before writing or modifying code, thoroughly inspect both repositories.

## A. Frontend Inspection

Inspect the complete admin-side frontend, especially:

- Admin dashboard and layout.
- Admin overview and statistics.
- Company/recruiter approval pages.
- Student management.
- Recruiter management.
- Career fair management.
- Job management and moderation.
- Admin management and invitations.
- Activity logs.
- Notifications.
- Settings.
- API service files.
- Redux Toolkit store and slices.
- Form validation schemas.
- Reusable components.
- Mock data and seed data.

For every admin page, identify:

1. What data is displayed?
2. Where does the data currently come from?
3. What actions can the admin perform?
4. What form fields are required?
5. What filters and search functionality exist?
6. What API endpoints are required?
7. What loading, error, and empty states already exist?

Pay particular attention to the actual frontend implementation instead of assuming that every feature described in this prompt already exists.

## B. Backend Inspection

Inspect:

- `AGENTS.md`
- `README.md`
- `package.json`
- Main application entry point.
- MongoDB connection.
- Existing Mongoose models.
- Authentication controllers.
- User registration and login.
- JWT access and refresh token implementation.
- Authentication middleware.
- Role-based authorization.
- Existing routes.
- Existing controllers.
- Email service and Nodemailer configuration.
- Notification system.
- Validation middleware.
- Error-handling middleware.
- Existing recruiter and student functionality.

## C. Architecture Comparison

After inspecting both repositories, prepare a report containing:

1. Existing frontend admin functionality.
2. Existing backend functionality.
3. Missing backend functionality.
4. Existing models that can be reused.
5. New models that are genuinely required.
6. Required API endpoints.
7. Frontend-to-backend integration mapping.
8. Potential conflicts with recruiter and student functionality.
9. Security concerns.
10. Proposed implementation phases.

**Do not start implementation until this inspection report is complete. Start with Phase 1 only.**

# 3. Existing Technology Stack

Follow the existing backend architecture.

Expected technologies:

- Node.js
- Express.js
- MongoDB
- Mongoose
- JWT authentication
- bcrypt
- Nodemailer
- Existing validation libraries
- Existing middleware and utilities

Important rules:

- Do not use Firebase.
- Do not use Supabase.
- Do not replace JWT authentication.
- Do not introduce an entirely new backend architecture.
- Do not unnecessarily install additional dependencies.
- Use ES modules if the existing backend uses ES modules.
- Follow existing naming conventions and response structures.
- Keep the existing student and recruiter APIs working.

# 4. Admin Authentication and Authorization

Implement secure admin authentication using the existing JWT system.

Requirements:

1. Admin must authenticate through the existing login system.
2. Verify the user's role on every protected admin request.
3. Reuse existing authentication middleware.
4. Create or reuse an `adminOnly` middleware.
5. Prevent students and recruiters from accessing admin endpoints.
6. Never trust a role supplied in the request body.
7. Do not allow public registration with the Admin role.
8. Support multiple admin accounts if supported by the existing design.
9. Prevent disabled or suspended admins from accessing protected resources.
10. Ensure authorization is enforced on the backend, not only in the frontend.

If a Super Admin role already exists in the frontend or backend, preserve it and implement its permissions consistently.

An ordinary admin must never be able to promote themselves to Super Admin.

# 5. Admin Dashboard and Overview Statistics

Implement the backend APIs required by the actual admin dashboard.

Suggested endpoint:

`GET /api/v1/admin/dashboard`

Return statistics such as:

- Total registered students.
- Total recruiters.
- Total companies.
- Pending company approvals.
- Approved companies.
- Rejected companies.
- Total career fairs.
- Active career fairs.
- Upcoming career fairs.
- Completed career fairs.
- Total job postings.
- Active job postings.
- Total candidate interactions/applications.
- Interviews scheduled.
- Recent platform activities.

Requirements:

1. Calculate statistics from MongoDB.
2. Use MongoDB aggregation pipelines where appropriate.
3. Avoid loading entire collections into application memory.
4. Return meaningful empty-state values.
5. Include recent activity with a reasonable limit or pagination.
6. Ensure statistics reflect actual database records.
7. Avoid hardcoded dashboard values.
8. Handle missing or empty collections safely.

Inspect the frontend dashboard to determine its exact statistics and response structure.

# 6. Company and Recruiter Approval Management

This is one of the most important admin responsibilities.

Implement the complete company approval workflow using the existing company and recruiter models.

Suggested endpoints:

- `GET /api/v1/admin/companies`
- `GET /api/v1/admin/companies/:id`
- `PATCH /api/v1/admin/companies/:id/approve`
- `PATCH /api/v1/admin/companies/:id/reject`

Requirements:

1. Admin can view all registered companies.
2. Admin can filter companies by:
   - Pending.
   - Approved.
   - Rejected.
3. Admin can search by company name.
4. Admin can search by recruiter name or email.
5. Admin can view complete company information.
6. Admin can approve a pending company.
7. Admin can reject a pending company.
8. Rejection must include a reason if required by the existing registration policy.
9. Record the admin responsible for approval or rejection.
10. Record approval/rejection timestamps.
11. Prevent unauthorized status changes.
12. Prevent repeated or invalid status transitions.
13. Notify the recruiter about the decision.
14. Ensure the company status is updated in the same database model used by recruiter functionality.

Important business rules:

- Follow the company registration and approval rules already agreed upon in the project.
- Do not invent additional rules regarding duplicate companies, multiple recruiters per company, or reapplication after rejection.
- If these policies remain undefined, identify them and ask before implementing assumptions.
- Approval must not automatically grant a recruiter access to another company's private data.
- Keep company approval status separate from recruiter account status.

# 7. Student Management

Implement admin APIs for managing student accounts.

Suggested endpoints:

- `GET /api/v1/admin/students`
- `GET /api/v1/admin/students/:id`
- `PATCH /api/v1/admin/students/:id/status`

Requirements:

1. List all registered students.
2. Support pagination.
3. Support searching by name and email.
4. Filter by account status.
5. View individual student profiles.
6. Display relevant student information:
   - Name.
   - University email.
   - Degree/program.
   - Skills.
   - Resume/profile completion.
   - Account status.
   - Registration date.
7. Allow authorized admins to suspend or reactivate student accounts.
8. Record the admin responsible for the action.
9. Record the suspension reason where appropriate.
10. Prevent admins from accidentally modifying protected authentication fields.

Security requirements:

- Never return password hashes.
- Never return refresh tokens.
- Never expose JWT secrets.
- Do not expose sensitive authentication information.
- Do not modify student academic records unless an explicitly defined feature requires it.
- Do not allow an admin to change their own role through student management endpoints.

# 8. Recruiter Management

Implement recruiter management endpoints.

Suggested endpoints:

- `GET /api/v1/admin/recruiters`
- `GET /api/v1/admin/recruiters/:id`
- `PATCH /api/v1/admin/recruiters/:id/status`

Requirements:

1. List all recruiters.
2. Search by recruiter name and email.
3. Filter by account status.
4. View recruiter details.
5. View associated company information.
6. View company approval status.
7. Suspend or reactivate recruiter accounts where authorized.
8. Record the admin who performed the action.
9. Notify recruiters when their account status changes.
10. Prevent unauthorized access to recruiter information.

Important:

- Keep recruiter account status separate from company approval status.
- Suspending a recruiter must not silently change the company's approval status.
- Enforce appropriate company ownership and access restrictions.
- Do not break existing recruiter authentication or registration.

# 9. Career Fair Management

Implement complete career fair CRUD functionality.

Suggested endpoints:

- `POST /api/v1/admin/fairs`
- `GET /api/v1/admin/fairs`
- `GET /api/v1/admin/fairs/:id`
- `PATCH /api/v1/admin/fairs/:id`
- `DELETE /api/v1/admin/fairs/:id`
- `PATCH /api/v1/admin/fairs/:id/status`

Inspect the existing frontend forms and validation schemas before deciding the exact fields.

Potential fields include:

- Fair title.
- Description.
- University.
- Venue.
- Start date.
- End date.
- Registration deadline.
- Fair status.
- Participating companies.
- Created by.
- Created timestamp.

Requirements:

1. Admin can create a career fair.
2. Admin can update fair information.
3. Admin can view all fairs.
4. Admin can search and filter fairs.
5. Admin can publish, draft, complete, or cancel fairs if supported by the existing frontend.
6. Validate date ranges.
7. Prevent invalid status transitions.
8. Prevent accidental deletion of fairs with existing participation or interaction records.
9. Use soft deletion or archival where appropriate.
10. Record which admin created or modified a fair.

Do not invent complex scheduling rules without checking existing project requirements.

# 10. Job Management and Moderation

Admin should have platform-level visibility into job postings.

Suggested endpoints:

- `GET /api/v1/admin/jobs`
- `GET /api/v1/admin/jobs/:id`
- `PATCH /api/v1/admin/jobs/:id/status`
- `DELETE /api/v1/admin/jobs/:id`

Requirements:

1. View all jobs across companies.
2. Search by job title.
3. Search by company.
4. Filter by active, draft, closed, or other existing statuses.
5. View complete job details.
6. Identify the recruiter/company responsible for each job.
7. Deactivate or remove inappropriate job postings where authorized.
8. Record the moderation reason.
9. Record the admin responsible for moderation.
10. Notify the relevant recruiter when moderation affects their job.
11. Preserve recruiter-side job CRUD functionality.
12. Ensure admin moderation does not accidentally change job ownership.

# 11. Admin Management and Super Admin

Inspect the existing frontend for Admin Management and Super Admin functionality.

If the application supports a Super Admin role, implement its permissions.

Suggested endpoints:

- `GET /api/v1/admin/admins`
- `POST /api/v1/admin/admins/invite`
- `GET /api/v1/admin/admins/:id`
- `PATCH /api/v1/admin/admins/:id/status`

Requirements:

1. Super Admin can view admin accounts.
2. Super Admin can invite new admins.
3. Invitations must use secure, expiring tokens.
4. Invitation links must be sent using Nodemailer.
5. Invited admins must complete account setup securely.
6. Super Admin can suspend or reactivate admins.
7. Ordinary admins cannot invite, promote, or suspend other admins unless explicitly authorized.
8. Prevent removing or suspending the last active Super Admin.
9. Prevent privilege escalation.
10. Record all admin-management actions in the audit log.

Security:

- Never store invitation tokens in plaintext if they are used for account setup.
- Store a secure token hash.
- Enforce expiration.
- Prevent token reuse.
- Validate invitation status.
- Do not expose invitation tokens in API responses.

If the current project does not have a Super Admin feature, first identify the existing permission design and propose the smallest compatible implementation.

Do not create public admin registration.

# 12. Admin Activity Logs and Audit Trail

Implement a proper audit logging system.

Create an `ActivityLog` model only if one does not already exist.

Suggested fields:

- `actorId`
- `actorRole`
- `action`
- `entityType`
- `entityId`
- `description`
- `metadata`
- `ipAddress` where available
- `createdAt`

Important activities to log:

- Company approved.
- Company rejected.
- Student suspended.
- Student reactivated.
- Recruiter suspended.
- Recruiter reactivated.
- Career fair created.
- Career fair updated.
- Career fair deleted or archived.
- Job moderated.
- Admin invited.
- Admin permissions changed.
- Admin suspended.
- Admin reactivated.

Suggested endpoints:

- `GET /api/v1/admin/activity-logs`
- `GET /api/v1/admin/activity-logs/:id`

Requirements:

1. Only authorized admins can access activity logs.
2. Support pagination.
3. Filter by actor.
4. Filter by action.
5. Filter by entity type.
6. Filter by date range.
7. Logs must be generated by the backend.
8. Do not trust activity log data submitted by the frontend.
9. Logs should be append-only through normal application operations.
10. Never log passwords, JWTs, refresh tokens, or sensitive personal information.
11. Record enough information to investigate administrative actions.

# 13. Notifications

Implement or reuse the existing notification infrastructure.

Admin notifications should cover relevant platform events:

- New recruiter/company registration.
- Company pending approval.
- Important platform events.
- Admin invitation events.

Recruiter notifications should cover:

- Company approval.
- Company rejection.
- Account suspension/reactivation.
- Job moderation decisions.

Requirements:

1. Reuse existing notification models and services.
2. Avoid duplicate notifications.
3. Use email notifications where the existing system requires them.
4. Keep email sending failures from corrupting successful database operations.
5. Use the existing Nodemailer configuration.
6. Follow the existing notification response format.
7. Do not create duplicate notification systems.

# 14. Database Models and Relationships

Before creating models, inspect existing Mongoose schemas.

Reuse existing models wherever possible.

Potential models:

- User.
- Company.
- Job.
- CareerFair.
- Notification.
- ActivityLog.
- AdminInvitation.

Requirements:

1. Define proper references between models.
2. Add indexes for frequently searched fields.
3. Use timestamps.
4. Use enums for defined statuses.
5. Avoid duplicate or unnecessary models.
6. Use transactions for multi-document operations where appropriate.
7. Ensure referential consistency.
8. Avoid duplicated data without a clear reason.
9. Use appropriate deletion/archival strategies.
10. Ensure new schemas remain compatible with existing recruiter and student operations.

Do not create a second User model or duplicate existing company/job models.

# 15. API Security and Validation

Security is mandatory.

Implement:

- JWT authentication.
- Role-based access control.
- Request validation.
- MongoDB ObjectId validation.
- Pagination limits.
- Search input validation.
- Safe update allowlists.
- Centralized error handling.
- Appropriate HTTP status codes.
- Rate limiting for sensitive operations.
- Protection against mass assignment.
- Protection against unauthorized resource access.
- Protection against privilege escalation.

Never trust IDs, roles, permissions, or ownership values supplied by the client without verifying them.

Never expose sensitive fields in API responses.

For list endpoints:

- Use server-side pagination.
- Use validated filters.
- Return consistent pagination metadata.
- Avoid unrestricted collection queries.

# 16. Frontend Integration

After backend functionality is implemented, integrate it with the actual admin frontend.

Repository:

https://github.com/faiz12457/Fair-Connect-Frontend

Requirements:

1. Inspect the existing admin API service structure.
2. Follow existing Axios configuration.
3. Reuse existing JWT access-token and refresh-token handling.
4. Follow existing Redux Toolkit conventions.
5. Create or update API service functions.
6. Create or update Redux slices only where needed.
7. Connect dashboard statistics to real backend data.
8. Connect company approval actions to backend APIs.
9. Connect student management to backend APIs.
10. Connect recruiter management to backend APIs.
11. Connect career fair CRUD to backend APIs.
12. Connect job moderation to backend APIs.
13. Connect activity logs to backend APIs.
14. Connect admin invitations if supported.
15. Replace mock data only when the corresponding API is ready.

For every admin page, implement:

- Loading states.
- Error states.
- Empty states.
- Success notifications.
- Form validation.
- Confirmation dialogs for destructive actions.
- Pagination.
- Search and filters.
- Correct API error handling.

Do not redesign the existing UI unnecessarily.

Do not remove existing features.

Do not hardcode backend data in the frontend.

Ensure the frontend does not rely on role checks as a replacement for backend authorization.

# 17. API Documentation

Document all implemented endpoints.

For every endpoint, include:

- HTTP method.
- URL.
- Authentication requirements.
- Required role/permission.
- Path parameters.
- Query parameters.
- Request body.
- Successful response.
- Error responses.

Include realistic request and response examples.

Document all new environment variables, if any.

Create or update:

`ADMIN_BACKEND_IMPLEMENTATION.md`

# 18. Testing

Test every important feature.

At minimum, verify:

### Authentication and Authorization
- Admin login.
- Missing JWT.
- Invalid JWT.
- Expired JWT.
- Student accessing admin endpoints.
- Recruiter accessing admin endpoints.
- Ordinary admin attempting Super Admin actions.
- Suspended admin attempting access.

### Company Management
- List companies.
- Search companies.
- Filter companies.
- View company details.
- Approve pending company.
- Reject pending company.
- Reject without required reason.
- Invalid approval transitions.
- Duplicate action prevention.

### Student and Recruiter Management
- List students.
- View student.
- Suspend student.
- Reactivate student.
- List recruiters.
- View recruiter.
- Suspend recruiter.
- Reactivate recruiter.
- Verify sensitive fields are never exposed.

### Career Fair Management
- Create fair.
- Update fair.
- List fairs.
- Search/filter fairs.
- Validate dates.
- Update fair status.
- Prevent invalid deletion.

### Job Moderation
- List jobs.
- View job.
- Update moderation status.
- Verify ownership is preserved.
- Verify recruiter notification.

### Admin Management
- Invite admin.
- Expired invitation.
- Reused invitation token.
- Unauthorized admin invitation.
- Last Super Admin protection.

### Activity Logs
- Verify logs are generated.
- Retrieve logs.
- Filter logs.
- Verify ordinary users cannot access logs.

### Regression Testing
- Existing student registration.
- Existing student login.
- Existing recruiter registration.
- Existing recruiter login.
- Existing recruiter company access.
- Existing recruiter job management.
- Existing refresh-token functionality.

Use the existing testing framework. If no framework exists, propose a minimal suitable setup before introducing new dependencies.

# 19. Implementation Strategy

Implement in phases. Do not make one massive change that is difficult to review or debug.

## Phase 1 — Repository Inspection and Architecture

- Inspect both GitHub repositories.
- Map all admin frontend pages.
- Identify existing backend functionality.
- Identify missing endpoints.
- Identify reusable models.
- Identify required database changes.
- Identify security and authorization requirements.
- Identify ambiguous business rules.
- Produce the implementation plan.

**Stop and present your findings before coding.**

## Phase 2 — Admin Security and Dashboard

- Implement admin middleware.
- Implement role permissions.
- Implement dashboard statistics.
- Add necessary indexes.
- Test authorization.

## Phase 3 — Company, Student, and Recruiter Management

- Implement company approval workflow.
- Implement student management.
- Implement recruiter management.
- Implement notifications.
- Add audit logging for administrative actions.

## Phase 4 — Career Fairs and Job Moderation

- Implement career fair CRUD.
- Implement job moderation.
- Add validation.
- Add authorization.
- Add audit logs.

## Phase 5 — Super Admin and Activity Logs

- Implement admin invitations.
- Implement admin management.
- Implement Super Admin permissions if supported.
- Implement activity log APIs.
- Test privilege restrictions.

## Phase 6 — Frontend Integration and Testing

- Connect admin pages to backend APIs.
- Replace mock data.
- Implement loading and error states.
- Verify filters and pagination.
- Test complete admin workflows.
- Perform regression testing on student and recruiter features.

# 20. Final Deliverables

When implementation is complete, provide:

1. Summary of implemented functionality.
2. List of new files.
3. List of modified files.
4. New or modified MongoDB models.
5. Complete API endpoint documentation.
6. Request and response examples.
7. Environment variables added or changed.
8. Required database indexes.
9. Security and authorization implementation details.
10. Frontend integration details.
11. Testing results.
12. Known limitations.
13. Remaining tasks.
14. Instructions to run and test the implementation.

Create or update:

`ADMIN_BACKEND_IMPLEMENTATION.md`

# 21. Critical Development Rules

- Inspect both repositories before coding.
- Treat the actual frontend as the source of truth for admin UI requirements.
- Treat the existing backend as the source of truth for existing architecture and database structures.
- Do not invent frontend functionality.
- Do not break existing student or recruiter functionality.
- Do not replace JWT with Firebase or Supabase.
- Do not duplicate existing models.
- Do not expose sensitive user data.
- Do not allow privilege escalation.
- Do not trust frontend permissions.
- Do not silently make business-policy decisions.
- Do not hardcode statistics or database records.
- Do not create unnecessary dependencies.
- Use reusable, maintainable code.
- Test every important endpoint.
- Implement in small, reviewable phases.

## FINAL INSTRUCTION

**Start with Phase 1 only.**

First inspect:

Frontend:
https://github.com/faiz12457/Fair-Connect-Frontend

Backend:
https://github.com/faiz12457/Fair-Connect-Backend

Then present:

1. Complete admin frontend functionality analysis.
2. Existing backend architecture.
3. Missing admin functionality.
4. Existing models that can be reused.
5. New models that are required.
6. Complete API endpoint mapping.
7. Security and role-permission plan.
8. Implementation roadmap.

Do not modify any files until I review the Phase 1 report and approve proceeding to Phase 2.