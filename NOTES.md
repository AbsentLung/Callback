# NOTES

Decision log for the code (product decisions live in docs/TLDR_Decisions.md). One line each: decision; alternative; trade-off.

## Decisions
- TypeScript ~6.0.3 everywhere; TS 7 is out; typescript-eslint and the Expo template don't support 7 yet.
- Workspace packages are consumed as TS source (no build step), run with tsx; alternative: compile each package; simpler now, but Docker images will need tsx too.
- `npm run dev` runs Core and Expo web with `&` plus a trap that kills the whole group on Ctrl-C or when either exits; alternative: add `concurrently`; no new dependency, but the two outputs interleave.
- Docker Postgres maps to host port 5433; alternative: 5432; avoids clashing with a native Postgres (Joey's Mac runs one).
- Diagram tooling under docs/ is not linted; alternative: lint it too; it's throwaway generator code.
- Removed the Expo template's LICENSE and .claude plugin settings, kept its AGENTS.md; alternative: keep them all; the license was Expo's, and the plugin is Joey's call.

- Integer identity PKs everywhere; alternative: UUIDs; simpler and smaller now, but ids are guessable (fine while single-user, localhost).
- `pg` (node-postgres) as the only driver; alternative: postgres.js; pg-boss already needs pg.
- Added `users.defaultMode` (A/B/C, default A), approved by Joey; API.md's PATCH /me already mentioned it.
- user_questions are plain typed columns relying on FileVault, approved by Joey; alternative: per-field AES-GCM bytea; keeps DB types, weaker at-rest protection until v3.
- Enum values (plan, autopilot, workSetup incl. `unknown`, location kind, match state, degree, EEO) chosen by me in the plan and approved with it.
- FKs from history tables (applications→matches, matches→jobs) are RESTRICT; alternative: cascade; deleting a search profile that has applications fails until we pick soft-delete or detach.
- `applications.matchId` is a plain index, not unique: every attempt is its own row, a retry gets a new one (reviewer fix; d2 said unique).
- `matches.jobId` is indexed so "Not interested" can skip a job across all profiles.
- `applications.resumeKey` is NOT NULL: an apply can't start without a resume.
- Seed is idempotent via find-or-create / ON CONFLICT DO NOTHING, and only creates the user when the users table is empty; alternative: truncate and reload; keeps user data intact on reruns.
- Seed user is `joey@example.com`; real email is set later via PATCH /me, so no personal details sit in git.
- The auth stub picks the lowest users.id at Core startup; Core refuses to start if nothing is seeded.
- DB tests use a separate `callback_test` database, dropped and re-migrated at every `npm test`; `npm test` therefore needs `docker compose up -d db`.
- Migration counting: generated `drizzle/` SQL and snapshot are left out of the ~500-line PR budget.

- Enum value lists live in @callback/shared and the Drizzle pgEnums are built from them; alternative: duplicate them; one source of truth for API and DB.
- API responses expose `hasResume` / `hasCoverLetter`, not storage keys; alternative: return the keys; keys stay a server detail.
- Dates are `YYYY-MM-DD` strings and timestamps ISO strings with offset in API bodies.
- `POST /matches/:id/apply` takes an optional mode (falls back to users.defaultMode); `POST /applications/:id/approve` carries the final, possibly edited answers, each with `saveToBank`.
- Draft answers carry `source` (answerBank | llm) and `confidence` (high | medium | low) per Q40.
- Assumption: `GET /me/resume` and `/applications/:id/resume` return the file itself, so they have no Zod body; multipart uploads are validated in the route, not here.
- Split the original PR 3 into API schemas (PR 4) and interfaces (PR 5) to stay under ~500 lines.

- LLM interface is one `generate({ system, prompt, json, temperature })` call returning text; alternative: chat messages + tool calls; enough for drafting and parsing now, extend when Claude lands.
- Ollama is called over its HTTP API with fetch; alternative: the `ollama` npm package; no extra dependency.
- Default model `qwen3:4b` (Q34); overridable with OLLAMA_MODEL. Requests send `think: false` so qwen3 skips its reasoning pass (slow on 8GB).
- Every Ollama call has a timeout (OLLAMA_TIMEOUT_MS, default 120 s) covering the whole request; alternative: no timeout; a stuck model would hang Apply.
- `rescore` queue ({ searchProfileId }): Core sends it when a profile is saved, the Fetch Service works it.
- Approving in mode A re-sends `apply` with the same applicationId; Apply resumes that attempt rather than creating a new row.
- Blob keys are validated (no `..`, no absolute paths) and writes go to a temp file then rename; alternative: trust callers; keys may later include user input like filenames.
- Schedules use `SCHEDULE_TZ`, defaulting to the machine's zone (Joey's change from ET).
- Queue payloads are Zod-checked on send and again on receive; pg-boss sits behind a small `JobQueue` interface (Q9).
- Every process that creates the queue upserts the schedules; alternative: only the Fetch Service does it; idempotent, so simpler.

- Apply mode A walks the form filling drafts (required fields block Next), records every question, stops before Submit; after approval it walks again with the approved answers (Joey); alternative: read all screens up front; impossible on real multi-step forms.
- Mode B with dry run off stops on the final screen for Joey to click Submit; modes A (after approval) and C submit themselves (Joey).
- Mode A picks its pass from GET /internal/applications/:id/answers (Joey): approved answers present with appliedAt null = approved pass, none = review pass; Core writes them into application_answers on approve and implements the route (core-api); alternative: answers in the queue payload; keeps answers out of pg-boss.
- Company cap is checked only by Core at enqueue time (Joey); alternative: internal cap route re-checked by Apply; small race if two applies are queued at once.
- Playwright is a runtime dependency of @callback/server (Apply drives Chromium in production); browsers come from `npx playwright install chromium`.
- Fake ATS is a Fastify app in src/apply/fakeAts with in-memory sessions; form bodies parsed with Node's `Request.formData()`; alternative: @fastify/multipart + @fastify/formbody; no new dependency.
- Fake ATS variants: standard, captcha, login, unsupported (a required custom listbox); its CAPTCHA widget is a stand-in a human clicks, Apply never touches it.
- Vitest loads `.env` (process.loadEnvFile) when it exists, so a worktree can set TEST_DATABASE_URL (this one: `callback_apply_test`); the Fetch branch adds the same, and whoever merges second drops their copy (Joey).
- Apply reads forms from the DOM (labels, `for`, aria-labelledby, fieldset legend) with no per-ATS adapters yet; alternative: Greenhouse/Lever/Ashby-specific readers first; one generic path tested on the fake ATS, adapters can come when real forms break it.
- Screen change is detected by heading + field names (a "fingerprint"), not URL or navigation events; alternative: wait for navigation; also works for single-page forms, but two screens with the same heading and fields would look the same.
- In-page reader is sent to Playwright as source text with a no-op `__name`; alternative: plain function; tsx's keepNames breaks a plain function in the browser (verified).
- Apply reaches Core only through a `CoreClient` interface (draftAnswers, progress, result); tests use `MemoryCoreClient`; the HTTP client comes with the worker.
- Added optional `options` to the draft-answers request; alternative: Apply maps free-text drafts onto options itself; Core can't draft a valid select/radio answer without the choices.
- Exported `ApplyMode` and `Handoff` types from @callback/shared next to their schemas.
- `APPLY_DRY_RUN` defaults to true and only the exact value `false` turns it off; anything else fails config validation.
- Dry run returns outcome `dryRun` and sends Core progress only, no result; alternative: a `dryRun` result outcome; the application stays unfinished (appliedAt null, no handoff), which is what it is.
- Mode B waits for the user (sign-in, CAPTCHA, unsupported field, unanswered required field, final Submit) up to `APPLY_HUMAN_WAIT_MINUTES` (default 30), then hands off; closing the window = failed.
- A CAPTCHA that isn't cleared is handoff `login` (Joey); alternative: add `captcha` to the enum; both mean a person has to finish it in the browser, so no schema change.
- Mode B never fills a sign-in form (no passwords are stored); the user signs in.
- "Submitted" means the screen after Submit has no form fields, no blocker and no errors; alternative: per-ATS confirmation checks; generic, could misread an odd confirmation page.
- Mode A sends Core a new result outcome `awaitingApproval` when drafts are ready; alternative: a progress step only; progress is free text for SSE, review needs a typed signal.
- Mode A review pass stops where a required field has no usable draft and asks for review then; the next pass gets further and any new question goes back to review; alternative: fill a placeholder to see later screens; never puts a made-up answer in the form.
- Mode A approved pass matches approved answers to questions by exact label text; a question not in the approved list is drafted (so Core records it) and sent back to review.
- A mode A job for an application that already has appliedAt does nothing and sends no result (outcome `alreadySubmitted`, internal to Apply); alternative: report failed; a duplicate job must not change a submitted application.
- Modes A and C share one walker with nobody at the browser (`autoWalk`): login wall / unsupported field = handoff, CAPTCHA = handoff `login` before Next or Submit, never clicked.
- Mode C bar (Q40): `answeredOnly` takes only answer-bank drafts; `confident` also takes generated drafts labelled high or medium, never low; alternative: confident = high only; Q40 labels story-based drafts medium, so high-only would make `confident` the same as `answeredOnly`.
- Mode C leaves optional questions blank when their draft is below the bar; a required one below the bar = handoff `newQuestions`.
- `ApplyContext.autopilot` unset falls back to `answeredOnly` (the stricter bar); the worker will pass the user's setting.
- Attestation checkboxes (label says agree, certify, attest, acknowledge, consent, confirm, declare, affirm, authorize, understand, have read) are ticked only from an answer-bank answer, never a generated draft, in every mode (review); alternative: trust high-confidence drafts; a model must never certify something for the user. Detection is by label, so an oddly worded attestation could slip past.
- Mode B final screen: if the user never clicks Submit, the result is failed "Timed out waiting for you to Submit", not a handoff (review).
- Core handlers parse bodies with the shared Zod schemas by hand and one error handler maps ZodError to 400; alternative: fastify-type-provider-zod; no new dependency, but no Fastify-level schema/OpenAPI yet.
- Unexpected (5xx) errors return a generic message and are logged; Fastify's own 4xx keep their message; Postgres unique violations (23505) become 409 `Already exists`.
- DB route tests use `createTestApp()`, which truncates every public table and reseeds before each file; alternative: transactions rolled back per test; simpler, and each test sees real commits.
- Worktrees share the one Postgres on 5433 but each gets its own test database via `TEST_DATABASE_URL` (core-api uses `callback_core_test`), because test setup drops its database; alternative: a Postgres per worktree; one container, no port juggling. `npm test` doesn't read .env, so export it in the shell.
- Joey's answers (2026-12-23): votes are only +1/-1 (no reason); not-interested sets every match for that job to skipped across the user's profiles; the company cap counts only submitted applications and also blocks an apply while another attempt at that company is queued or running; saving a search profile only enqueues a rescore (fetch owns the ranker).
- POST /me/skills by name reuses an existing skill case-insensitively, else creates it; alternative: exact-name match; avoids "typescript" vs "TypeScript" duplicates in the shared picklist.
- POST /me/skills for a skill you already have updates its years (201 either way); alternative: 409; simpler for the resume-confirm flow.
- GET /me/questions returns all nulls before the first PUT; alternative: 404; the client always gets the same shape.
- Added `@fastify/multipart` (approved by Joey) for resume and cover-letter uploads; 10 MB limit, one file per request.
- Uploads are PDF or DOCX, decided by the file's magic bytes (a DOCX zip also needs a .docx name or DOCX mimetype); alternative: trust the client mimetype; a renamed .txt can't get in.
- Each resume upload gets a new key (`resumes/<userId>/<uuid>.<ext>`); the old blob is deleted only if no application row points at it; alternative: overwrite one key per user; applications keep the exact file they sent.
- Resume parse (POST /me/resume/parse) is split into its own PR because it needs a PDF/DOCX text-extraction library, not yet approved.
- Progress steps are typed: opening | reading | drafting | waitingForYou | submitting, message free text (Joey). Apply keeps a local copy in src/apply/steps.ts until app-ui's shared `applySteps` lands, then imports it.
- Apply-click step (Joey): if the first page has no form, follow one visible link or button named exactly like "Apply" / "Apply now" / "Apply for this job" on the same site, at most once; still no form = handoff `unsupported`. Links are opened with goto (so target=_blank can't open a popup); off-site links are never followed.
- "Same site" compares the last two hostname labels; alternative: a public-suffix list; no new dependency, but two different sites under e.g. co.uk would count as one.

## Stubs and limitations
- Fetch and Apply entry points are stubs that log and exit (workers come later).
- docker-compose runs Postgres only; the three services get added once they do real work (CLAUDE.md says compose runs all of them).
- docs/diagrams/2-data-model.png is not re-rendered: render.mjs needs puppeteer, Excalidraw fonts and a Linux Chrome path not set up here. d2.mjs is current.
- Field-level encryption of `user_questions` is deferred to v3; v1 relies on FileVault (Joey, 2026-12-23).
- The Ollama provider is tested only against a mocked fetch; no Ollama server was running when it was written.
- Fetch and Apply entry points don't start pg-boss workers yet; only the queue setup exists.
- PATCH /matches: the vote "reason" is dropped; votes are just +1 / -1 (reviewer decision).
- No separate `plans` table yet; `users.plan` enum only (daily caps by plan come with v3).
- No app tests yet; Vitest covers packages/* only.
- Generic form reader only knows native inputs; custom widgets (role=listbox etc.) are reported as `unsupported`, and only a field labelled resume/CV gets a file.
- Apply has no cancel support yet (POST /applications/:id/cancel); it comes with the worker.
- Work history and education don't check endDate >= startDate (the shared schemas don't either).
- The original upload filename isn't stored (no column); downloads are named `resume.pdf` / `resume.docx`.
- If the DB update fails after a resume upload, the new blob is left orphaned on disk.
- `ApplyStep` is duplicated in Apply until app-ui adds `applySteps` to @callback/shared.
