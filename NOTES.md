# NOTES

Decision log for the code (product decisions live in docs/TLDR_Decisions.md). One line each: decision; alternative; trade-off.

Service notes live in notes/; one file per service, so parallel branches don't collide here.
- Apply Service decisions and limitations: notes/apply.md.
- The Fetch entry point runs the `fetch` worker (rescore and dailyPick workers come with the ranker); the Apply worker is described in notes/apply.md.

## Decisions
- Fetch Service (sources, normalize, save, ranker, workers) decisions and limits are in notes/fetch.md.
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
- List pages carry `counts` for every tab (matches: new/saved/skipped/applied per search profile; applications: needsYou/applied), and `GET /applications` takes `?tab=needsYou|applied` (default applied), approved by Joey; alternative: a separate counts endpoint; one request fills both the list and the tab labels.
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

- Core handlers parse bodies with the shared Zod schemas by hand and one error handler maps ZodError to 400; alternative: fastify-type-provider-zod; no new dependency, but no Fastify-level schema/OpenAPI yet.
- Unexpected (5xx) errors return a generic message and are logged; Fastify's own 4xx keep their message; Postgres unique violations (23505) become 409 `Already exists`.
- DB route tests use `createTestApp()`, which truncates every public table and reseeds before each file; alternative: transactions rolled back per test; simpler, and each test sees real commits.
- Worktrees share the one Postgres on 5433 but each gets its own test database via `TEST_DATABASE_URL` (core-api uses `callback_core_test`), because test setup drops its database; alternative: a Postgres per worktree; one container, no port juggling. Set it in .env; vitest.config.ts loads .env itself.
- Joey's answers (2026-12-23): votes are only +1/-1 (no reason); not-interested sets every match for that job to skipped across the user's profiles; the company cap counts only submitted applications and also blocks an apply while another attempt at that company is queued or running; saving a search profile only enqueues a rescore (fetch owns the ranker).
- POST /me/skills by name reuses an existing skill case-insensitively, else creates it; alternative: exact-name match; avoids "typescript" vs "TypeScript" duplicates in the shared picklist.
- POST /me/skills for a skill you already have updates its years (201 either way); alternative: 409; simpler for the resume-confirm flow.
- GET /me/questions returns all nulls before the first PUT; alternative: 404; the client always gets the same shape.
- Added `@fastify/multipart` (approved by Joey) for resume and cover-letter uploads; 10 MB limit, one file per request.
- Uploads are PDF or DOCX, decided by the file's magic bytes (a DOCX zip also needs a .docx name or DOCX mimetype); alternative: trust the client mimetype; a renamed .txt can't get in.
- Each resume upload gets a new key (`resumes/<userId>/<uuid>.<ext>`); the old blob is deleted only if no application row points at it; alternative: overwrite one key per user; applications keep the exact file they sent.
- Resume parse (POST /me/resume/parse) is split into its own PR because it needs a PDF/DOCX text-extraction library, not yet approved.
- Added `unpdf` (PDF text, no native code) and `mammoth` (DOCX text), approved by Joey; alternative: pdf-parse; older and less maintained.
- Resume text sent to the model is capped at 8,000 chars (~2k tokens) so prompt + JSON reply fit Ollama's default 4k context; alternative: raise num_ctx in the provider; that's a foundation-owned change and costs RAM on an 8GB Mac.
- Resume parse validates each skill, job and school on its own and drops only the bad ones, returning `dropped: n` (Joey); a malformed basics field (bad email/URL) is set to null and not counted in `dropped`; only a non-JSON or non-object reply is a 502. Empty strings become null first because small models write "" for unknowns.
- LLM failures (down, timeout) are 502; unreadable or text-less files are 422.
- Picklist search (skills, companies, locations) is a case-insensitive substring match, prefix matches first, then shorter names, capped at 25; `%` and `_` match literally; alternative: trigram or full-text search; enough for picklists of this size.
- Picklists live in the jobs module (core/jobs); locations return `path` from location_ancestors (depth > 0, nearest first), loaded in one extra query.
- Search profile edits (PATCH and the job-title, location and exclusion PUTs) queue a `rescore` only, per Joey; Fetch owns ranking.
- Assumption (unconfirmed): creating a search profile queues a `fetch` for it, since a new profile has nothing to rescore; alternative: wait for the 6-hourly run or Refresh.
- Deleting a search profile that has applications is a 409 (applications keep their match, FK is RESTRICT); alternative: soft-delete; still open.
- Child-list PUTs dedupe (titles and keywords case-insensitively, keeping the first spelling) and check every id exists first, so a bad id is a 400 naming the list, not an FK error.
- Core gets the pg-boss `JobQueue` in main.ts; route tests use `recordingQueue()`, a fake that records sends, so queue delivery itself is covered only by foundation's pgBossQueue test.

## Stubs and limitations
- docker-compose runs Postgres only; the three services get added once they do real work (CLAUDE.md says compose runs all of them).
- docs/diagrams/2-data-model.png is not re-rendered: render.mjs needs puppeteer, Excalidraw fonts and a Linux Chrome path not set up here. d2.mjs is current.
- Field-level encryption of `user_questions` is deferred to v3; v1 relies on FileVault (Joey, 2026-12-23).
- The Ollama provider is tested only against a mocked fetch; no Ollama server was running when it was written.
- PATCH /matches: the vote "reason" is dropped; votes are just +1 / -1 (reviewer decision).
- No separate `plans` table yet; `users.plan` enum only (daily caps by plan come with v3).
- No app tests yet; Vitest covers packages/* only.
- Work history and education don't check endDate >= startDate (the shared schemas don't either).
- The original upload filename isn't stored (no column); downloads are named `resume.pdf` / `resume.docx`.
- If the DB update fails after a resume upload, the new blob is left orphaned on disk.
- Resume parse is tested with a fake LLM (canned JSON reply); it hasn't been run against a real Ollama model, so prompt quality with qwen3:4b is unverified.
- Resumes longer than 8,000 chars are cut off; the response says so with `truncated: true` but the end isn't read.
- Scanned (image-only) PDFs aren't supported: no OCR.
