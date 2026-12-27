# Fetch Service notes

Decision log for the Fetch Service (product decisions live in docs/TLDR_Decisions.md). One line each: decision; alternative; trade-off.

## Decisions
- Fetch sources return a common `SourcePosting` (fields mapped, nothing inferred); salary from text, annualizing, level, years and location ids happen in normalize; alternative: each source normalizes fully; one place for the shared rules, sources stay thin.
- Each posting is Zod-checked on its own and bad ones are skipped and counted; alternative: fail the whole board; one odd posting doesn't hide a company's other jobs.
- Polite HTTP: at least 1.5 s between requests to the same host, 30 s timeout, generic user agent; alternative: a rate-limit library; no dependency, and ATS boards are one request each.
- Ashby: only the base `Salary` component counts (equity, bonus, commission ignored); unlisted jobs are dropped.
- Source fixtures are trimmed real responses (GitLab and Airbnb on Greenhouse, Palantir and an empty Spotify board on Lever, Ramp and Linear on Ashby, recorded 2026-12-23); like migrations, they're left out of the ~500-line PR budget.
- Approved by Joey (2026-12-23): `company_boards` + `user_watch_companies`; `jobs.level`, `jobs.minYears`, `jobs.titleKey` with index (companyId, titleKey); no job_skills table, skills matched against posting text at scoring time; nullable `matches.pickedAt` for the daily pick.
- `jobs.employmentType` enum (fullTime, partTime, contract, intern, unknown; default unknown), approved by Joey 2026-12-27, so the profile's fullTimeOk/partTimeOk/contractOk/internOk can be applied after saving.
- `jobs.postedAt` (nullable) keeps the source's posted date (review): firstSeen alone would make every old posting look new on the first fetch, and recency scoring needs the real date; null when the source gives none.
- Ranker (decided in review): employmentType `unknown` counts as full-time when checking fullTimeOk/partTimeOk/contractOk/internOk, since most postings never say and fullTimeOk is the default.
- Ranker: `matches.score` is 0–100 (app-ui assumes that range); alternative: 0–1; no conversion in the app.
- `jobs.titleKey` is NOT NULL with no default; alternative: default ''; an empty key would silently dedupe unrelated jobs. Safe to add because nothing has written jobs yet.
- The (companyId, titleKey) index replaces the plain (companyId) index; alternative: keep both; the composite serves companyId lookups too.
- `company_boards` PK is (sourceId, boardToken) with an index on companyId; it's global, not per user, because a board is a fact about the company. `user_watch_companies` (userId, companyId) is the per-user part (Q16) and cascades when the user goes.
- vitest.config.ts loads .env with process.loadEnvFile when the file exists (Joey's fix), so TEST_DATABASE_URL comes from .env; variables already set in the shell still win.
- Rescore (the `rescore` job) scores one profile against open, primary (duplicateOf null) jobs at the companies its user watches, in one transaction: upsert matches on (searchProfileId, jobId) changing only `score`, so state, vote, fitNote and pickedAt are never touched; a new match starts `skipped` when the job is skipped on another of the user's profiles, and rescoring never un-skips; untouched matches (state new, no vote, no pickedAt, no application row) whose open job no longer passes are deleted, since applications reference matches with RESTRICT and a delete would roll back the whole rescore (review); matches on closed jobs are kept.
- The Fetch Service entry point works both `fetch` and `rescore`; a fetch queues a rescore per affected profile, and Core queues one when a profile is saved.
- Ranker (Q21) is a pure `scoreJob(job, profileContext)`: dealbreakers first (excluded company, source or company size; work setup not allowed; employment type not allowed, unknown counting as full-time; USD pay whose top is below the floor; an excluded keyword or skill as a whole word in title or description; a resolved place outside every profile place), then a 0–100 score = skills 35 + title 20 + level 15 + years 10 + location 10 + recency 10.
- Parts: skills = share of the skills the posting mentions that the user has; title = best share of a profile title's words found in the job's titleKey; level = 1 for a wanted level, 0.5 one step away; years = 1 if the user has enough, 0.5 if up to 2 short; location = 1 inside (or a wider area holding) a profile place; recency = 1 up to 3 days old, fading to 0 at 30 (postedAt, else firstSeen). Anything the job or profile doesn't say scores 0.5, so missing data neither helps nor sinks a job; alternative: score unknowns 0; most postings lack years or a resolvable place today.
- Salary isn't a score part: below the floor is a dealbreaker, and no-salary jobs sort last (Q24) in the feed and the daily pick; alternative: penalize no salary in the score; keeps the score about fit.
- Wanted levels come from the profile's job titles via the same title rules as jobs ("Senior SWE" → senior); user years = work history with overlaps counted once.
- Skill names of 3 characters or fewer (Go, AWS) match case-sensitively, so "go-to-market" isn't Go; longer names ignore case.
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

## Stubs and limitations
- The Apply entry point is still a stub; the Fetch entry point runs the `fetch` worker (rescore too; dailyPick comes next).
- Greenhouse's jobs endpoint has no work setup, employment type or structured pay; normalize infers them from the text.
- Assumption: duplicate jobs (duplicateOf set) get no matches, so a skip on the primary covers its copies.
- Fetch tests run against their own database (`TEST_DATABASE_URL=…/callback_fetch_test` on 5433) so they don't wipe other worktrees' `callback_test`; set it in .env (vitest loads it).
- Salary parsing handles $, £ and € symbols plus a trailing 3-letter code; other symbols (¥, ₹, R$) are not parsed yet.
- The seeded location tree is small (NYC, SF, London, Berlin, Paris and their parents), so most posting locations don't resolve until GeoNames is seeded; those jobs are saved with no job_locations.
- d2.mjs is updated but only syntax-checked: running it needs `roughjs`, which isn't installed (same as on main), so the PNG isn't re-rendered.
- Dedupe needs a shared location id, so jobs whose locations don't resolve (most, until GeoNames) are never linked as duplicates.
- titleKey drops parentheticals, so a cross-source copy titled "Market Manager (Fixed-Term)" would merge with a permanent "Market Manager" in the same city.
- The career-page source list is hardcoded in dedupe.ts; it moves to a column on `sources` if aggregators need ranking too.
- A board that really does drop to zero jobs never closes them; they stay open until the board lists something again (closing them would need, say, two empty fetches in a row).
- Sources without a fetcher yet (HiringCafe, LinkedIn, Indeed, HN, Remotive) are logged as skipped when a company has a board on them.
- Only USD pay is checked against the salary floor (no currency conversion); a GBP or EUR posting is never excluded for pay.
- `sp_exc_markets` can't be applied yet: companies have no market column.
- Jobs whose place doesn't resolve can't be excluded by location, so with today's small tree many out-of-area jobs still get matches (scored neutral on location).
- Rescore passes the kept job ids in one NOT IN list, so a single profile with more than ~65k candidate jobs would hit Postgres' parameter cap.
