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
- List pages carry `counts` for every tab (matches: new/saved/skipped/applied per search profile; applications: needsYou/applied), and `GET /applications` takes `?tab=needsYou|applied` (default applied), approved by Joey; alternative: a separate counts endpoint; one request fills both the list and the tab labels.
- Review drafts live in their own table, application_drafts (Joey): application_answers keeps only what was sent. `GET /applications/:id` returns `drafts` while `appliedAt` is null; a null answer means "Needs you". Core builds the table and d2.mjs; shared has the schema (`applicationDraftSchema`, `draftSources`, `confidences`).
- Apply progress steps are the shared `applySteps` enum: opening, reading, drafting, waitingForYou, submitting (Joey); SSE events carry one of them in `step`.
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

- App UI built against MSW mocks (Joey); handlers follow docs/API.md under `http://127.0.0.1:4000/api/v1`; alternative: wait for Core routes; screens progress in parallel, and turning MSW off later is the only switch.
- App deps approved by Joey: msw, expo-router (+ its required peers expo-linking, expo-constants, react-native-safe-area-context, react-native-screens), @tanstack/react-query, Jest via jest-expo + @testing-library/react-native.
- App tests run with Jest (jest-expo), not Vitest; root `npm test` runs Vitest then the app's Jest; alternative: Vitest for RN; RN/Expo modules need jest-expo's transforms and mocks.
- Top bar combines both wireframes (Matches, Applications, Needs you, settings); profile picker and Refresh sit in the matches screen's toolbar; alternative: put them in the global bar; they only apply to matches.
- Metro gets a small resolver that maps `./x.js` to `x.ts` for workspace packages; alternative: drop `.js` from shared imports; server packages keep NodeNext-style imports.
- Jest: custom environment keeps Node's fetch (Expo replaces it with a stubbed native fetch) and fake timers leave nextTick/setImmediate/queueMicrotask real, because renderRouter enables fake timers and MSW needs those queues.
- Tests live outside src/app: Expo Router treats every file there as a route.
- The app's `api()` reads errors as Core's `{ error }` body (core-api errors.ts) and sends `content-type: application/json` only with a body, since Fastify 400s a JSON POST with an empty body (reviewer).
- Matches feed split into three PRs (mock data + hooks; list + card actions; detail pane, Apply mode menu, keys, mobile) to stay under ~500 lines.
- Assumption: `GET /search-profiles` returns a cursor page; `POST /matches/:id/apply` returns 201 with the new application (list-item shape); a company-cap refusal is 409 with Core's `{ error }` body holding the message to show.
- Assumption: starting an apply moves the match to `applied` (so it leaves New), even before `appliedAt` is set.
- Assumption: match `score` is 0-100 and shown rounded.
- Skip and Apply are hidden on skipped/applied cards; pressing the active vote again clears it (sends `vote: null`).
- Matches detail pane shows beside the list at >= 900px wide; narrower screens are list-only and a card opens `/matches/[id]` full screen (wireframe note); alternative: a modal; a route keeps Back working on phones.
- Keyboard shortcuts (J/K, S, A, ↑/↓) are web only and ignored while typing or with Cmd/Ctrl/Alt; A applies in the default mode, the menu is for other modes.
- Apply ▾ marks the default mode from `GET /me` (`defaultMode`); card Apply and the A key send no mode, so Core uses the default.
- Matches list is a FlatList with infinite scroll (`useInfiniteQuery`, 25 per page, next page on `onEndReached` via `nextCursor`), per the design (reviewer); tab counts come from the first page.
- Apply review tags: unchanged answer-bank answer = "Saved answer" (no toggle, already in the bank); LLM draft = "Drafted · will save/not saved"; empty = "Needs you"; typed into an empty one = "Your answer"; changed draft = "Edited". All but Saved answer toggle `saveToBank`.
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

## Stubs and limitations
- Fetch and Apply entry points are stubs that log and exit (workers come later).
- docker-compose runs Postgres only; the three services get added once they do real work (CLAUDE.md says compose runs all of them).
- docs/diagrams/2-data-model.png is not re-rendered: render.mjs needs puppeteer, Excalidraw fonts and a Linux Chrome path not set up here. d2.mjs is current.
- Field-level encryption of `user_questions` is deferred to v3; v1 relies on FileVault (Joey, 2026-12-23).
- The Ollama provider is tested only against a mocked fetch; no Ollama server was running when it was written.
- Fetch and Apply entry points don't start pg-boss workers yet; only the queue setup exists.
- PATCH /matches: the vote "reason" is dropped; votes are just +1 / -1 (reviewer decision).
- No separate `plans` table yet; `users.plan` enum only (daily caps by plan come with v3).
- App UI runs only against MSW mocks; no screen has talked to the real Core yet. Core will also need CORS for the Expo web origin.
- MSW mock list endpoints ignore `cursor`/`limit` and return `nextCursor: null`, except the matches list, whose mock cursor is a plain offset.
- Settings and applications routes are placeholders until their screen PRs land.
- Apply review: the resume row says "from your profile" (no filename is stored); cover letter uploads via expo-document-picker (Joey approved) as multipart `PUT /applications/:id/cover-letter`, field `file`, PDF or Word only; the alternative, a hidden <input type=file>, would be web only.
- Cover-letter PUT response and size limit aren't specified; the app relies on 2xx and doesn't cap size. Native reads the picked uri into a Blob with fetch (untested on device).
- Tests mock expo-document-picker (jest.mock), since the OS file dialog can't run in Jest.
- `api()` sends the JSON content-type only for string bodies, so FormData gets fetch's multipart boundary.
- Save for later sends `PATCH /applications/:id/drafts/:draftId { answer?, saveToBank? }` (Joey) for each changed draft, only the changed fields, in parallel; the alternative, one bulk PUT, would mean a second route shape. A blank answer is stored as null (needs you). Core builds the route; mocked here.
- Apply progress SSE is web only: React Native has no built-in EventSource, and a polyfill would be a new dependency. Native shows the step from page state only.
- Core doesn't replay past steps, so a review opened after the fact starts the tracker at "Waiting for you" (assumed; drafts present means Apply already stopped there).
- Mock SSE handler is registered in the browser worker only (MSW's sse() needs EventSource, which Jest's Node lacks); screen tests set the step locally after approve, and `subscribeToProgress` has its own unit test with a fake EventSource.
- Approve and cancel responses aren't specified; the app only relies on 2xx. Mock approve returns 202 and pushes one "submitting" step; mock cancel deletes the application and its drafts.
- The detail pane has no Requirements section: jobs store one `summary`, not separate requirements.
- The wireframe's grey "possible" card (e.g. location unclear) isn't shown: no API field says a match is uncertain.
- Salaries are always shown with `$`; `jobs.currency` is ignored for now.
- MSW mock errors copy Core's `{ error }` shape (400 adds `issues`).
- MSW mock company cap is hardcoded (Plaid is "at the cap"), not counted from applications.
- Work history and education don't check endDate >= startDate (the shared schemas don't either).
- The original upload filename isn't stored (no column); downloads are named `resume.pdf` / `resume.docx`.
- If the DB update fails after a resume upload, the new blob is left orphaned on disk.
