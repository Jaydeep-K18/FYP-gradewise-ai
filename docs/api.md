# GradeWise API contract

Base path `/api`. JSON in and out, except the upload (multipart) and file/CSV downloads.
All request/response shapes are zod schemas in `shared/src` — the type named in each row is exported from `@gradewise/shared`.

**Auth:** session is a JWT in an httpOnly cookie (`gw_session`). The browser sends it automatically; the client must use `credentials: 'include'`. Every state-changing request (POST/PUT/PATCH/DELETE) must send the header `X-Requested-With: gradewise` (CSRF guard) — requests without it get 403.

**Errors:** non-2xx responses have the body `ApiError`: `{ error: { code, message, details? } }`.
Codes: `VALIDATION` (400, `details` = `[{ path, message }]`), `UNAUTHENTICATED` (401), `FORBIDDEN` (403), `NOT_FOUND` (404), `CONFLICT` (409), `PAYLOAD_TOO_LARGE` (413), `RATE_LIMITED` (429), `INTERNAL` (500).
Every resource is scoped to the signed-in teacher; another teacher's ids return 404.

| Method & path | Request | Response | Notes |
|---|---|---|---|
| GET `/health` | — | `HealthResponse` | Public. `aiIsMock: true` → show a "mock AI" banner. |
| POST `/auth/register` | `RegisterInput` | `AuthResponse` (201) | Sets cookie. 409 if email taken. |
| POST `/auth/login` | `LoginInput` | `AuthResponse` | Sets cookie. 401 on bad credentials. |
| POST `/auth/logout` | — | 204 | Clears cookie. |
| GET `/auth/me` | — | `AuthResponse` | 401 when signed out. |
| GET `/dashboard` | — | `DashboardResponse` | |
| GET `/assessments` | — | `AssessmentListResponse` | Newest first. |
| POST `/assessments/import` | multipart: `questionPaper`, `answerKey` (PDF or image, one each) | `AssessmentImportResponse` | The AI reads a **draft** from the two documents. Nothing is saved: the client shows it for the teacher to check, then sends `POST /assessments`. Marks that neither document states stay `null`, and every problem is listed in `issues`/`warnings`. 400 for missing, invalid or identical files; 503 without an AI key; 429/502/504 for AI failures. |
| POST `/assessments` | `AssessmentInput` | `AssessmentResponse` (201) | |
| GET `/assessments/:id` | — | `AssessmentResponse` | |
| PUT `/assessments/:id` | `AssessmentInput` | `AssessmentResponse` | 409 when `rubricLocked` (submissions exist). Keep `id` on existing questions/criteria. |
| DELETE `/assessments/:id` | — | 204 | Deletes its submissions, files and evaluations. |
| POST `/assessments/:id/duplicate` | — | `AssessmentResponse` (201) | Copy of the rubric with no submissions. |
| GET `/assessments/:id/progress` | — | `ProgressResponse` | Poll every ~2 s while `active`. |
| POST `/assessments/:id/submissions` | multipart: `files` (1–60), fields `UploadFields` | `UploadResponse` (201) | Accepted files are queued for processing immediately. Invalid files are listed in `rejected`. |
| GET `/assessments/:id/submissions` | — | `SubmissionListResponse` | |
| GET `/assessments/:id/review-queue` | query `status=pending\|decided\|all` (default pending), `level=` optional | `ReviewQueueResponse` | Sorted required → recommended → routine, then risk. |
| POST `/assessments/:id/evaluations/bulk-approve` | `BulkApproveInput` | `BulkApproveResponse` | Approves pending *routine* suggestions only. |
| GET `/assessments/:id/results` | — | `ResultsResponse` | |
| GET `/assessments/:id/results.csv` | — | `text/csv` attachment | Teacher-approved marks only; pending cells are empty. |
| GET `/assessments/:id/insights` | — | `InsightsResponse` | AI-vs-teacher agreement, measured from decisions. |
| GET `/assessments/:id/audit` | query `limit` (default 100) | `AuditListResponse` | Newest first. |
| GET `/review-queue` | — | `ReviewQueueResponse` | Pending items across all assessments (max 200). |
| GET `/submissions/:id` | — | `SubmissionDetailResponse` | Evaluations ordered by question order. |
| PATCH `/submissions/:id` | `SubmissionUpdate` | `{ submission: Submission }` | Correct the student name / ID. |
| DELETE `/submissions/:id` | — | 204 | |
| POST `/submissions/:id/reprocess` | — | `{ submission: Submission }` | Re-queues extraction + grading. 409 if any question already has a teacher decision (reopen those first) or it is already processing. |
| GET `/submissions/:id/files/:index` | — | file bytes | Original upload, `Content-Type` = its mime type. Private: needs the session cookie. |
| POST `/evaluations/:id/decision` | `DecisionInput` | `EvaluationResponse` | approve / edit / reject. |
| POST `/evaluations/:id/reopen` | — | `EvaluationResponse` | Back to pending; audited. |
| GET `/evaluations/:id/history` | — | `AuditListResponse` | |
| GET `/htr/overview` | — | `HtrOverview` | Handwriting dataset: writers (pseudonyms, consent), documents, status counts, releases. |
| POST `/htr/import` | — | `{ documents, lines, newLines }` | Loads `doc.json` files written by `gradewise_htr.ingest`. Never overwrites a person's transcription or decision. |
| GET `/htr/documents/:docId` | — | `HtrDocumentDetail` | Pages with all lines in reading order. |
| GET `/htr/documents/:docId/pages/:page/image` | — | JPEG | Deskewed page image. Private. |
| GET `/htr/lines/:lineId/image` | — | PNG | The exact line crop the recogniser sees. Private. |
| PATCH `/htr/lines/:lineId` | `HtrLineUpdate` | `{ line: HtrLine }` | approve (needs text) / unreadable / rejected / pending, plus flags. Stored verbatim with history. |
| PUT `/htr/writers/:writerId/consent` | `HtrConsentUpdate` | `HtrOverview` | Records who recorded consent and when. |
| POST `/htr/releases` | `HtrReleaseCreate` | release summary (201) | Freezes approved lines of consenting writers, excluding lines flagged `pii`. 409 if the name exists. |

## Semantics the client must respect

- `Submission.pages` maps the submission-wide page number used by `ExtractedAnswer.pages` / `regions[].page` to `{ fileIndex, pageInFile }`. Fetch the file from `/submissions/:id/files/:fileIndex`; render `pageInFile` for PDFs.
- `AnswerRegion.box` is `[yMin, xMin, yMax, xMax]` normalised to 0–1000 of the page's height/width.
- `Evaluation.ai.suggestedMarks` is a **suggestion**. Only `decision.finalMarks` counts. `Submission.finalTotal` is null until every question is decided.
- `review.level` orders the queue; it never removes the need for a teacher decision.
- `Evidence.verified === false` means the server could not find the quote in the transcription — display it as unverified, never as evidence.
- `ai.selfReportedConfidence` is uncalibrated; label it "AI self-reported" and keep it visually secondary. `signals.riskScore` is for sorting only and must not be shown as a percentage or confidence.
- `ai.isMock` / `extraction.isMock` → label the content "Mock data".
