# NOTES

Decision log for the code (product decisions live in docs/TLDR_Decisions.md). One line each: decision; alternative; trade-off.

Service notes live in notes/; one file per service, so parallel branches don't collide here.
- Apply Service decisions and limitations: notes/apply.md.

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

- Fetch sources return a common `SourcePosting` (fields mapped, nothing inferred); salary from text, annualizing, level, years and location ids happen in normalize; alternative: each source normalizes fully; one place for the shared rules, sources stay thin.
- Each posting is Zod-checked on its own and bad ones are skipped and counted; alternative: fail the whole board; one odd posting doesn't hide a company's other jobs.
- Polite HTTP: at least 1.5 s between requests to the same host, 30 s timeout, generic user agent; alternative: a rate-limit library; no dependency, and ATS boards are one request each.
- Ashby: only the base `Salary` component counts (equity, bonus, commission ignored); unlisted jobs are dropped.
- Source fixtures are trimmed real responses (GitLab and Airbnb on Greenhouse, Palantir and an empty Spotify board on Lever, Ramp and Linear on Ashby, recorded 2026-12-23); like migrations, they're left out of the ~500-line PR budget.
- Approved by Joey (2026-12-23): `company_boards` + `user_watch_companies`; `jobs.level`, `jobs.minYears`, `jobs.titleKey` with index (companyId, titleKey); no job_skills table, skills matched against posting text at scoring time; nullable `matches.pickedAt` for the daily pick.
- `jobs.employmentType` enum (fullTime, partTime, contract, intern, unknown; default unknown), approved by Joey 2026-12-27, so the profile's fullTimeOk/partTimeOk/contractOk/internOk can be applied after saving.
- `jobs.postedAt` (nullable) keeps the source's posted date (review): firstSeen alone would make every old posting look new on the first fetch, and recency scoring needs the real date; null when the source gives none.
- Ranker (later PR, decided in review): employmentType `unknown` counts as full-time when checking fullTimeOk/partTimeOk/contractOk/internOk, since most postings never say and fullTimeOk is the default.
- Ranker: `matches.score` is 0–100 (app-ui assumes that range); alternative: 0–1; no conversion in the app.
- `jobs.titleKey` is NOT NULL with no default; alternative: default ''; an empty key would silently dedupe unrelated jobs. Safe to add because nothing has written jobs yet.
- The (companyId, titleKey) index replaces the plain (companyId) index; alternative: keep both; the composite serves companyId lookups too.
- `company_boards` PK is (sourceId, boardToken) with an index on companyId; it's global, not per user, because a board is a fact about the company. `user_watch_companies` (userId, companyId) is the per-user part (Q16) and cascades when the user goes.
- vitest.config.ts loads .env with process.loadEnvFile when the file exists (Joey's fix), so TEST_DATABASE_URL comes from .env; variables already set in the shell still win.
- Fetch run: companies = those on any watch list (or the profile owner's, for a profile refresh) that have at least one board; fetched one at a time, then a `rescore` is queued per search profile of the users in scope; alternative: score inline after saving; keeps the ranker one worker for both paths (fetch and profile save).
- A source counts as fetched completely only if every board answered and no posting failed validation; a skipped invalid posting would otherwise look closed.
- Source exclusions (sp_exc_sources) are applied when scoring, not when fetching, because they're per profile and boards are per company; alternative: skip a source nobody's profiles allow; saves requests, but is more joins for little gain with a hand-picked watch list.
- Worker logs are JSON lines on stdout (`service`, `event`, fields), via a tiny `jsonLog`; alternative: pino; no new dependency, and the Activity screen can read them later.
- One company's save error is logged and the run moves on to the next company.
- saveJobs works per (company, source) in one transaction: upsert on (sourceId, externalId) refreshing every source field, replace job_locations, then close open jobs not seen this fetch; a job seen again is reopened (closedAt = null). Callers pass all of a company's boards on that source together, with `complete: false` if any failed so nothing is closed by mistake; an empty result also closes nothing (review: a glitchy empty 200 would otherwise close every job at the company); alternative: per board; jobs carry no board token, so closing per board isn't possible.
- firstSeen = first fetch, lastSeen = latest fetch, postedAt = source's date; upserts go in chunks of 500 rows (Postgres' 65,535-parameter cap).
- Dedupe (Q20): open jobs of one company with the same titleKey sharing a location id are one group; primary = career-page source (Greenhouse, Lever, Ashby) first, then earliest firstSeen, then lowest id; only copies on another source get duplicateOf. Recomputed for touched titles after every save, so a copy is freed when its primary closes; alternative: link same-board twins too; on the recorded boards those were separate roles ("(Evening Shift)", a fixed-term contract, different salaries).
- Location text resolves to the most specific seeded place consistent with every part ("New York, NY (HQ)" → New York City); noise words (Remote, HQ, Office) are dropped; if any other part is unknown, contradicts, or two places tie, no location is stored; alternative: best effort on the parts we know; "Paris, Texas" must not become Paris, France. This compares names only at ingest; matching jobs to profiles stays a join on location ids.
- A two-letter part after the first is read as a US state code ("Miami, FL"); on its own it's a country alias ("DE" = Germany).
- `jobs.summary` holds the full plain-text description, since skills are matched against posting text and `raw` is never read by app logic; alternative: a new `description` column; reuses the existing column, but the name undersells it.
- Work setup: the source's value wins; otherwise "hybrid" in the title or locations → hybrid, any remote location or "Remote" in the title → remote, else unknown. Per-place remote is kept on job_locations.remote.
- Pay is stored annual: year ×1, month ×12, biweekly ×26, week ×52, day ×260, hour ×2080 (Q24); amounts outside 10k–5M a year are dropped as misreads; alternative: keep whatever parses; a wrong salary is worse than none (no-salary jobs just sort last).
- Salary from description text only counts as a range, or a single amount with a period ("$10,000/month"), and needs a currency symbol or code; "$" alone means USD, and a pay word (salary, pay, compensation, wage, rate, base, earnings, OTE, range) must come within 80 characters before it; alternative: accept any money figure; avoids reading deal sizes, revenue or benefits ("HRA up to $10,000 per year") as pay.
- `jobLevels` enum (intern, junior, mid, senior, staff, principal, manager, director, executive, unknown) detected from the title only; "lead" counts as senior, plain "Manager" titles (Product, Account) stay unknown; alternative: ask the LLM; free and predictable, and unknown is never guessed.
- `minYears` = the largest minimum (1–20) among "N years" tied to experience ("N+ years of/in … experience", "N years experience", same sentence, no other number between); alternative: any "N years" (review: "grown 10x in 2 years … 15 years of history" returned 15); misses phrasings without the word "experience", which is the safer error.
- Approved by Joey: "Not interested" skips the job on all the user's profiles; the ranker creates new matches for an already-skipped job as skipped, and rescoring never un-skips.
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

## Stubs and limitations
- The Fetch entry point runs the `fetch` worker (rescore and dailyPick workers come with the ranker); the Apply worker is described in notes/apply.md.
- docker-compose runs Postgres only; the three services get added once they do real work (CLAUDE.md says compose runs all of them).
- docs/diagrams/2-data-model.png is not re-rendered: render.mjs needs puppeteer, Excalidraw fonts and a Linux Chrome path not set up here. d2.mjs is current.
- Field-level encryption of `user_questions` is deferred to v3; v1 relies on FileVault (Joey, 2026-12-23).
- The Ollama provider is tested only against a mocked fetch; no Ollama server was running when it was written.
- PATCH /matches: the vote "reason" is dropped; votes are just +1 / -1 (reviewer decision).
- No separate `plans` table yet; `users.plan` enum only (daily caps by plan come with v3).
- No app tests yet; Vitest covers packages/* only.
- Greenhouse's jobs endpoint has no work setup, employment type or structured pay; normalize infers them from the text.
- Assumption: duplicate jobs (duplicateOf set) get no matches, so a skip on the primary covers its copies.
- Fetch tests run against their own database (`TEST_DATABASE_URL=…/callback_fetch_test` on 5433) so they don't wipe other worktrees' `callback_test`; set it in .env (vitest loads it).
- Salary parsing handles $, £ and € symbols plus a trailing 3-letter code; other symbols (¥, ₹, R$) are not parsed yet.
- The seeded location tree is small (NYC, SF, London, Berlin, Paris and their parents), so most posting locations don't resolve until GeoNames is seeded; those jobs are saved with no job_locations.
- d2.mjs is updated but only syntax-checked: running it needs `roughjs`, which isn't installed (same as on main), so the PNG isn't re-rendered.
- Work history and education don't check endDate >= startDate (the shared schemas don't either).
- The original upload filename isn't stored (no column); downloads are named `resume.pdf` / `resume.docx`.
- If the DB update fails after a resume upload, the new blob is left orphaned on disk.
- Dedupe needs a shared location id, so jobs whose locations don't resolve (most, until GeoNames) are never linked as duplicates.
- titleKey drops parentheticals, so a cross-source copy titled "Market Manager (Fixed-Term)" would merge with a permanent "Market Manager" in the same city.
- The career-page source list is hardcoded in dedupe.ts; it moves to a column on `sources` if aggregators need ranking too.
- A board that really does drop to zero jobs never closes them; they stay open until the board lists something again (closing them would need, say, two empty fetches in a row).
- Sources without a fetcher yet (HiringCafe, LinkedIn, Indeed, HN, Remotive) are logged as skipped when a company has a board on them.
- Resume parse is tested with a fake LLM (canned JSON reply); it hasn't been run against a real Ollama model, so prompt quality with qwen3:4b is unverified.
- Resumes longer than 8,000 chars are cut off; the response says so with `truncated: true` but the end isn't read.
- Scanned (image-only) PDFs aren't supported: no OCR.
