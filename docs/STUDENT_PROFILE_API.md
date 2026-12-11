# Student profile API and Postman guide

## Implementation

The four routes below reuse JWT authentication, database account eligibility and token-version checks, student-only role authorization, the existing `Student` model, `asyncHandler`, `ApiError`, and `ApiResponse`. Registration already creates the profile. These endpoints never create profiles or accept another user's ID. No schema, dependencies, environment settings, or authentication endpoints changed.

| Method | Endpoint | Successful data |
| --- | --- | --- |
| GET | /api/v1/students/me | `{ "profile": { ... } }` (complete own profile) |
| PATCH | /api/v1/students/me | `{ "profile": { ... } }` |
| POST | /api/v1/students/me/onboarding | `{ "profile": { ... } }` |
| PATCH | /api/v1/students/me/privacy | `{ "privacy": { ... } }` |

Success uses HTTP 200 and `{ "statusCode": 200, "success": true, "message": "...", "data": { ... } }`.
For example, privacy returns:

```json
{
  "statusCode": 200,
  "success": true,
  "message": "Student privacy updated successfully",
  "data": {
    "privacy": { "showCgpa": false, "showLinks": true, "hiddenFairs": [] }
  }
}
```

Student errors use `{ "statusCode": 400, "success": false, "message": "...", "errors": [] }` with the appropriate status. Mongoose validation errors include field paths and messages. Unexpected failures return a generic 500 without database details. This error adapter is scoped to student routes; existing authentication error behavior remains unchanged.

## Validation and assumptions

- Profile fields: name, phone, batch, semester, cgpa, skills, certifications, bio, fyp (title, abstract, stack, supervisor), links (github, linkedin, portfolio).
- Strings must actually be strings and are trimmed. Name cannot be blank. Arrays contain nonempty strings; empty arrays clear them. Certifications remain strings, matching the schema.
- Semester is an integer from **1 to 8**, preserving the schema. No conflicting semester specification was found in the repository. CGPA is a finite JSON number from 0 to 4. Numeric strings are rejected.
- Phone accepts an empty string or 7–15 digits with an optional leading `+`. Send unformatted local/international numbers, e.g. `03001234567` or `+923001234567`.
- Links accept HTTP/HTTPS URLs without embedded credentials, or empty strings to clear them. Links need not use a particular host.
- Unknown/protected fields, dotted keys, MongoDB operators, and unknown nested fields are rejected, even when accompanied by valid fields. Null is not a clearing operation.
- Nested updates use dotted `$set` paths to preserve omitted siblings. Arrays replace the corresponding array. All database updates enable Mongoose validators.
- Privacy accepts only top-level showCgpa/showLinks booleans and hiddenFairs arrays of 24-character hexadecimal ObjectId strings. Fair existence is not checked; fair management is outside this task.
- Normal PATCH rejects empty/no-op bodies and cannot change onboarded. Onboarding accepts `{}` because registration supplies every required schema field (userId, name, email, rollNo, department). It validates the merged document before atomically setting onboarded. Missing stored required data returns 400; a missing profile returns 404. Repeated or competing onboarding returns 409. Optional fields are not newly mandatory.
- Profile name edits affect `Student.name` only. `User.name` returned by authentication remains unchanged; account synchronization is outside these profile APIs.
- Own profiles include CGPA/links even when hidden. No recruiter access, QR sharing, or consent flow is added. Responses use Cache-Control: no-store.

## Postman setup

1. Start the configured backend with `npm start` (Windows PowerShell can use `npm.cmd start`). Use an isolated transaction-capable MongoDB database and controlled email recipient.
2. Set Postman environment variables `baseUrl` to `http://localhost:3000` and `accessToken` to the access token from `POST {{baseUrl}}/auth/login`. Register and verify a student through existing authentication endpoints first.
3. Set collection Authorization to Bearer Token `{{accessToken}}`. For writes select Body ? raw ? JSON (`Content-Type: application/json`). The student endpoints use access JWTs, not refresh cookies.
4. Create the four requests from the endpoint table. Use GET with no body. Use these write examples:

PATCH `{{baseUrl}}/api/v1/students/me`:

```json
{
  "name": "Faiz Rizvi",
  "phone": "03001234567",
  "batch": "2023",
  "semester": 7,
  "cgpa": 3.4,
  "skills": ["JavaScript", "React", "Node.js", "MongoDB"],
  "fyp": { "title": "FairConnect", "stack": ["Node.js"] },
  "certifications": ["JavaScript Fundamentals"],
  "links": { "github": "https://github.com/example", "portfolio": "https://example.com" },
  "bio": "Computer Science student interested in software engineering."
}
```

POST `{{baseUrl}}/api/v1/students/me/onboarding` (fresh, not onboarded student):

```json
{ "semester": 7, "skills": ["JavaScript"], "bio": "Interested in software engineering." }
```

PATCH `{{baseUrl}}/api/v1/students/me/privacy`:

```json
{ "showCgpa": false, "showLinks": true, "hiddenFairs": [] }
```

For success requests add this Postman test; select `profile` or `privacy` as appropriate:

```js
pm.test("Successful response", () => {
  pm.response.to.have.status(200);
  const json = pm.response.json();
  pm.expect(json.success).to.eql(true);
  pm.expect(json.data).to.have.property("profile");
});
```

For each negative case below assert the expected status and `success === false`. Run GET after failed writes to confirm persisted data did not change.

## Postman test matrix

| Area | Request or setup | Expected |
| --- | --- | --- |
| Authentication | Each endpoint with Authorization disabled | 401 |
| Authentication | Each endpoint with invalid/expired/refresh JWT | 401 |
| Authorization | Each endpoint with recruiter/admin/super_admin token | 403 |
| Authorization | Student JWT whose database role changed to recruiter | 403 |
| Eligibility | Suspended/unverified account | 403 |
| Revocation | Stale tokenVersion JWT | 401 |
| GET | Registered student | 200, full profile including private fields, no account password |
| Ownership | GET with `?userId=<another student ID>` | Still returns authenticated student's profile |
| Missing profile | Isolated fixture with valid student User but no Student document; test all endpoints | 404; no new profile created |
| PATCH | Full example above | 200, persisted fields visible on GET |
| Nested PATCH | Seed fyp title/supervisor and both links, then send only `{ "fyp": { "title": "New" }, "links": { "portfolio": "https://example.org" } }` | Other nested values preserved |
| CGPA | `{ "cgpa": -1 }`, 4.1, or string `"3.4"` | 400 |
| Semester | `{ "semester": 9 }`, 0, 1.5, or string `"7"` | 400 |
| Phone | `{ "phone": "abc" }` or numeric phone | 400 |
| Skills | `{ "skills": "React" }`, `[123]`, or `[""]` | 400 |
| Protected fields | Separate PATCH requests containing email, role, userId, status, password, emailVerified, tokenVersion, rollNo, department, onboarded, resume, bookmarks, or privacy | 400 |
| Injection | `{ "$set": { "name": "Other" } }` or `{ "fyp.title": "Other" }` | 400 |
| Empty body | PATCH `{}`, absent body, or `{ "fyp": {} }` | 400 |
| Onboarding | Valid example on existing uncompleted registration profile | 200, onboarded true; same profile ID and document count |
| Onboarding | `{}` on fresh valid registration profile | 200; optional fields need not be submitted |
| Required data | Isolated legacy/corrupt fixture missing required stored name/email/rollNo/department; POST `{}` | 400; onboarded remains false |
| Onboarding invalid | `{ "semester": 9 }` or `{ "name": "" }` | 400; onboarded remains false |
| Onboarding repeated | Repeat successful request | 409; original values preserved |
| Onboarding concurrent | Send two completion requests concurrently for fresh student | One 200 and one 409; one profile |
| Privacy | Separate `{ "showCgpa": false }` and `{ "showLinks": false }` requests | 200; omitted settings preserved |
| Privacy IDs | `{ "hiddenFairs": ["507f1f77bcf86cd799439011"] }`, then `{ "hiddenFairs": [] }` | 200; array replaced then cleared |
| Privacy boolean | `{ "showCgpa": "false" }` or `{ "showLinks": 0 }` | 400 |
| Privacy IDs invalid | `{ "hiddenFairs": ["invalid"] }`, `[123]`, or string | 400 |
| Privacy unrelated | `{ "name": "Other" }` or `{ "privacy": { "showCgpa": false } }` | 400 |
| Database failure | Controlled database outage during read/write | 500, generic JSON error; verify no partial onboarding update |

Fixture corruption/deletion is for a disposable test database only. Missing identity fields cannot be removed through these APIs. Do not edit production records to test these cases.

## Files and validation scope

Created: four controllers under `controllers/studentController/`, `validators/studentValidator.js`, `routes/studentRoutes.js`, `middlewares/studentErrorMiddleware.js`, `tests/student.test.js`, and this guide. Modified: `index.js` to mount the router and its error adapter.

`npm test` runs HTTP tests with mocked database operations plus real Mongoose document validation in student tests. It does not exercise MongoDB query execution, actual database concurrency, indexes, SMTP, or Postman. Run the manual matrix separately before deployment.

## Resume uploads

`POST /api/v1/students/me/resume` accepts `multipart/form-data` with exactly one file field named **resume**. Use the same Bearer access token as other student routes. Only PDF files up to **5 MiB (5,242,880 bytes)** are accepted. File extension, MIME type, PDF header, and end marker are checked. These checks are basic format checks, not malware scanning or full PDF parsing. Multer holds the bounded upload in memory; no temporary file is written by this endpoint.

Configure the existing Cloudinary helper's environment variables:

```dotenv
CLOUD_NAME=your-cloud-name
CLOUDINARY_API_KEY=your-api-key
CLOUDINARY_API_SECRET=your-api-secret
```

The Cloudinary SDK is a runtime dependency. The endpoint uploads a uniquely named raw, authenticated asset, and stores metadata in the existing Mixed `resume` field without a schema migration. `resume.url` is the protected Cloudinary asset URL, not a public download link. Use `data.download.url` to download; it expires after five minutes. `GET /api/v1/students/me/resume` issues a fresh link for the authenticated owner. Treat signed links as temporary bearer credentials; anyone holding one can use it until it expires. No recruiter sharing API is introduced.

Example upload response (values illustrative):

```json
{
  "statusCode": 200,
  "success": true,
  "message": "Student resume uploaded successfully",
  "data": {
    "resume": {
      "provider": "cloudinary",
      "publicId": "student-resumes/generated-id.pdf",
      "url": "https://res.cloudinary.com/your-cloud/raw/authenticated/v123/student-resumes/generated-id.pdf",
      "resourceType": "raw",
      "type": "authenticated",
      "mimeType": "application/pdf",
      "originalName": "resume.pdf",
      "size": 12345,
      "uploadedAt": "2026-12-11T00:00:00.000Z"
    },
    "download": {
      "url": "https://api.cloudinary.com/v1_1/your-cloud/raw/download?...signed-parameters...",
      "expiresAt": "2026-12-11T00:05:00.000Z"
    }
  }
}
```

In Postman:

1. Create POST `{{baseUrl}}/api/v1/students/me/resume`, Authorization Bearer `{{accessToken}}`.
2. Select Body ? form-data; add key `resume`, change its type from Text to File, select a PDF. Let Postman generate the multipart Content-Type header and boundary.
3. Expect 200; verify `data.resume` metadata and open `data.download.url`. GET `/api/v1/students/me` should include the same resume metadata.
4. Upload a replacement PDF and verify it is now current. Previous managed assets are deleted after the save. Old legacy/unmanaged resume values are not deleted from external storage.
5. GET `/api/v1/students/me/resume` should return 200 and a fresh signed download link. Check that the unsigned asset URL cannot fetch the file. Verify link expiration in a live Cloudinary environment.
6. Negative cases: absent file, wrong field name, extra text fields, multiple files, DOCX/image upload, or non-PDF content renamed as PDF ? 400; over 5 MiB ? 413; missing/invalid token ? 401; non-student ? 403; missing profile/resume ? 404. Cloudinary upload failure ? 502. Database failure ? 500. Concurrent profile replacement conflict ? 409; retry using a new request.

Replacement uses a conditional database update against the previous resume value. A losing upload is cleaned up. If a database write throws, a follow-up read checks whether it committed before deleting the new asset; if that read also fails, the asset is retained for reconciliation. Cleanup failures are logged generically and may leave orphan assets; they do not undo a successful save. There is no background cleanup worker in this implementation.

Additional files: `controllers/studentController/studentResume.js`, `middlewares/resumeUploadMiddleware.js`, and `tests/resume.test.js`. Updated: `fileUploads/cloudnary.js`, `routes/studentRoutes.js`, `package.json`, and `package-lock.json`. The existing local-path helper now cleans up safely and propagates upload failures instead of silently returning null on failure.

The implementation follows Cloudinary's [Node upload API](https://cloudinary.com/documentation/node_image_and_video_upload) and [authenticated media and time-limited download guidance](https://cloudinary.com/documentation/control_access_to_media). Cloudinary PDF delivery may require account-level PDF delivery settings; verify with the configured account. Automated tests mock Cloudinary and MongoDB; they do not upload real files to the provider.
