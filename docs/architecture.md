# GradeWise AI — Architecture

A modular monolith with a separate background worker. One TypeScript codebase, three npm workspaces.

```
Browser (React)  ──HTTPS, session cookie──▶  Express API  ──▶  MongoDB
                                                │   ▲            ▲  (data + job queue [+ GridFS files])
                                  private file  │   │ enqueue    │ claim / update
                                  storage ◀─────┘   │            │
                                                    └──── Worker ┴──▶ htr-service (Python, CPU): pages → lines → our TrOCR
                                                                 └──▶ AI provider (Gemini): rubric grading of TEXT only
```

The handwriting recogniser is the project's own fine-tuned model (`htr/`). It runs as a small FastAPI service because training and inference need PyTorch/Transformers; the application itself stays MERN. Only the worker talks to it (localhost or a private network, optional shared token `HTR_SERVICE_TOKEN`).

| Workspace | Role |
|---|---|
| `shared/` | zod schemas + types for every request/response. API validates with them; the client is typed by them. Contracts change here first. |
| `server/` | Express API (`src/index.ts`), worker (`src/worker.ts`), pipeline, storage, tests. |
| `client/` | React app: dashboard, rubric builder, upload/progress, review workspace, results, insights. |

## Server layout

| Path | Responsibility |
|---|---|
| `src/config.ts` | Validated environment configuration. Fails fast on bad config. |
| `src/models.ts` | Mongoose models: User, Assessment (questions → criteria), Submission, Evaluation, Job, AuditEvent, WorkerHeartbeat, and the handwriting dataset: HtrWriter (consent), HtrDocument, HtrLine (transcription, status, flags, history). |
| `src/services/htrDataset.ts` | Annotation workspace import, line verification, consent, immutable training releases. |
| `src/http/` | Auth/session, CSRF guard, error handling, routes. Every query is scoped to the signed-in teacher. |
| `src/services/` | Upload validation, serialisation to shared DTOs, decisions + audit, results/CSV/insights/review queue. |
| `src/storage.ts` | `FileStorage` interface; `local` (private folder) and `gridfs` drivers. |
| `src/ai/` | `AiProvider` interface, Gemini implementation, mock implementation. |
| `src/pipeline/` | `htr.ts` (stage 1 with our HTR model + question association), `extract.ts` (stage 1 vision-LLM baseline), `grade.ts` (stage 2), `routing.ts` (review routing), `text.ts` (deterministic text checks), `process.ts` (orchestration). |
| `src/jobs/queue.ts` | MongoDB-backed persistent job queue and worker loop. |

## Processing pipeline

Document understanding and grading are **separate stages with separately stored outputs**, so an error can be attributed to the stage that caused it.

1. **Upload** — type checked by file content (magic bytes), size and page limits, PDF opened to count pages, SHA-256 duplicate check. Original stored privately; a job is queued. The HTTP request returns immediately.
2. **Stage 1: reading the handwriting.** Default engine `htr` (`htr.ts`): the scan goes to htr-service, which renders pages, deskews, segments text lines and recognises each line with our fine-tuned TrOCR model, returning line boxes (0–1000 page coordinates) and a per-line confidence. The server then assigns lines to questions **by written markers only** ("Q2", "Ans 3"; a bare "3)" only for the next unstarted question and marked *inferred*); text before any marker stays unassigned instead of being guessed. Identity is never read from the paper by a model on this path. Per-line confidence drives legibility and the `LOW_RECOGNITION_CONFIDENCE` review reason; it is labelled *uncalibrated* until `calibrate.py` has been run on held-out verified lines.
   The HTR stage runs as explicit, separately recorded steps:
   1. **Segment and recognise (htr-service):** deskew, remove notebook rules and margin lines, find text lines (detector seeds + two-pass ink assignment, so missed words and margin labels join their row), then read each line with the **small→base cascade**: TrOCR-small reads every line, TrOCR-base re-reads lines whose calibrated confidence is below `HTR_CASCADE_THRESHOLD` (0.8), and the more confident reading is kept. Each line carries its box, calibrated confidence and the model that produced it; each page carries its **ink coverage** (share of the writing that ended up in a read line).
   1b. **Flag unread writing:** a page with ink coverage below `HTR_MIN_INK_COVERAGE` (0.85, provisional) gets a page-quality issue, so writing that was seen but not read is never silently dropped.
   2. **Drop page furniture:** notebook headers such as "Date", "Page" and "classmate", and lone page numbers at the page edge.
   3. **Associate lines with questions** by written markers.
   4. **Build the grader's transcript:** a line whose calibrated confidence is below `HTR_ILLEGIBLE_BELOW` (default 0.15, provisional) becomes `[illegible]`, so no mark can rest on an invented reading. The raw reading of every line is kept for the teacher.
   5. **Record per-stage stats** on the extraction: lines, furniture, unassigned, illegible, low-confidence, answers found, recognition seconds.
   *Baseline engine `gemini-vision`* (`extract.ts`, labelled as such in the extraction record): the model transcribes each question's answer verbatim with page numbers, a bounding region, legibility and how the answer was matched to its question. It is told never to correct or complete the student's text and to write `[illegible]` for unreadable words. It sees the questions but **not** the answer key. A **second independent read** produces a second transcription; word-level agreement between the two is stored per answer.
3. **Stage 2: grading** (`grade.ts`) — text only. The model judges each rubric criterion and must quote the student's words as evidence. The server then:
   - rejects output that does not cover every criterion (no silent patching);
   - clamps marks to each criterion's range and half-mark steps, flagging any correction;
   - **verifies every quote against the transcription** (`text.ts`); unverifiable quotes are marked as such. A one-letter quote (a multiple-choice answer such as "B") must match a whole word of the answer;
   - repeats grading (`GRADING_RUNS`, default 2) and records the spread between runs.
   Blank answers get a deterministic 0 suggestion and unreadable answers get no suggestion — neither calls the model.
4. **Review routing** (`routing.ts`) — a pure function turns the measured signals into a level (`required` / `recommended` / `routine`) plus human-readable, stage-labelled reasons. Thresholds are named constants and are provisional (not yet calibrated).
5. **Teacher decision** — approve, edit (optionally per criterion) or reject-and-replace. `decision.finalMarks` is written only by `applyDecision` / bulk approval, both of which require a signed-in teacher and write an audit event. A paper becomes `finalized` only when every question has a decision.

## Job queue

Jobs live in MongoDB (`Job` collection): no Redis needed at this scale.
- Atomic claim with `findOneAndUpdate`; a 5-minute lease renewed while working. If a worker dies, the lease expires and another worker reclaims the job.
- A partial unique index allows one live job per submission, so double submits cannot duplicate work.
- Transient AI failures (429 / 5xx / timeout) re-queue with exponential backoff up to `JOB_MAX_ATTEMPTS`; permanent failures (bad key, missing file) fail immediately with a readable message; the teacher can retry.
- Processing is idempotent: a stored extraction is reused on retry; evaluations are upserted per (submission, question); evaluations with a teacher decision are never overwritten.
- Workers publish a heartbeat; the UI warns when no worker is online.

## AI provider abstraction

`AiProvider.generateStructured({ task, system, parts, schema })` returns data validated against a zod schema. Prompts and output schemas belong to the pipeline, not the provider, so adding a vendor is one class. The Gemini provider adds a per-minute rate limiter, an ordered model fallback chain with cooldown for overloaded models, error classification, and JSON-schema structured output. The mock provider never reads the paper; its output is flagged `isMock`, labelled in the UI and always routed to required review.

## Security boundaries

- Passwords hashed with bcrypt; session is a JWT in an httpOnly, SameSite=Lax cookie (Secure in production); auth endpoints rate-limited.
- CSRF: state-changing requests must carry a custom header that cross-site forms cannot send.
- Authorization: every resource lookup includes `owner`; other teachers' ids return 404.
- Uploaded papers are never publicly addressable; files stream only through an authenticated, owner-checked route. Storage keys are server-generated and path-checked.
- AI keys live only in server environment variables. Logs redact cookies and credentials and never contain document contents.
- Student text is treated as data: both prompts instruct the model to ignore instructions written on the paper; CSV export neutralises formula injection.
- Helmet security headers with a restrictive Content-Security-Policy.

## Deployment shape (not yet deployed)

One web service runs the API and serves the built client from the same origin; one worker service runs `start:worker` (or `EMBEDDED_WORKER=true` on hosts without background workers); MongoDB Atlas for data; `STORAGE_DRIVER=gridfs` where the disk is ephemeral.
