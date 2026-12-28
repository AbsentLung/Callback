# Core Service notes

Decision log for Core (packages/server/src/core). One line each: decision; alternative; trade-off. Entries before 2026-12-27 are in the root NOTES.md.

## Decisions
- Creating a search profile queues a `fetch` for it: confirmed by Joey (was an assumption in NOTES.md).
- Attempt state (Joey): `applications.endedAt`, `cancelledAt` (nullable timestamps) and `error` (nullable text). Running = endedAt null; failed = endedAt set with appliedAt and handoff null; cancel sets cancelledAt and endedAt; retry is a 409 while endedAt is null; alternative: a status enum.
- Check constraints: appliedAt or cancelledAt set implies endedAt set, so a submitted or cancelled attempt can never look running; alternative: rely on app code; cheap, and Apply writes these rows too.
- `users.resumeName` / `applications.resumeName` (Joey) hold the uploaded filename, cleaned to its last path segment, no control characters, max 200 chars; `applications.resumeName` is nullable like `users.resumeName`, so a resume uploaded before this column still applies.
- Downloads send `Content-Disposition` with an ASCII fallback plus `filename*=UTF-8''…` (RFC 6266), so accented or quoted names survive; falls back to `resume.<ext>` when no name is stored.
- `applications.dismissedAt` (nullable, Joey) hides an attempt from the Applications screen; nothing reads it until the screen-7 routes.
- Matches list will sort jobs with a listed salary first, then by score (Fetch's ask, Q24).
- Exclusions parse: the model returns names, not ids. Markets, company sizes and sources must come from the lists in the prompt (others dropped); companies and skills are matched case-insensitively in the DB, and unknown ones become keywords so "no Coinbase" still filters; alternative: drop unknowns, or create companies/skills; assumption, not confirmed by Joey.
- Exclusions parse returns only what the text says, not merged with the profile's current lists; the client merges and saves with PUT (which replaces everything).
- Each list in the model's reply is checked on its own (non-strings, empties and >100-char entries dropped); only a non-JSON or non-object reply is a 502, like resume parse.
- Answer search ranks by pg_trgm `word_similarity(q, question)` ≥ 0.3, plus literal substring hits, closest first, max 50; no `q` lists newest first; alternative: plain `%` similarity; that scores a short query against a long question too low.
- POST /answers saves with `approved: true` (API.md: "Save an approved answer"); one answer per question per user, compared case-insensitively, so a second copy is a 409; alternative: upsert; confirmed by Joey. Approve with saveToBank updates the existing answer instead (Joey).
- /internal/* is registered only when CORE_SERVICE_TOKEN is set (else 404, per API.md); an onRequest hook compares SHA-256 digests of the bearer token with `timingSafeEqual`, so length isn't leaked; 401 otherwise.
- Internal routes look attempts up by id, not by the auth-stub user: Apply is a service acting for the attempt's owner.
- Result handling (only while endedAt is null, else 409, row locked FOR UPDATE): submitted → appliedAt + endedAt and match.state = applied; failed → error + endedAt; handoff → handoff + endedAt; awaitingApproval → no change, so the attempt stays running and the company stays blocked during review.
- POST /matches/:id/apply returns 201 with the application list item (Joey; the app parses it with applicationListItemSchema); mode falls back to users.defaultMode; needs a resume (409) and an open job (409 if closedAt is set).
- Company cap check runs in a transaction holding `pg_advisory_xact_lock(userId)`, so two quick applies can't both pass; a running attempt (endedAt null) at the same company is a 409, and only submitted attempts (appliedAt within companyCapDays) count toward companyCapMax.
- If queueing the apply fails, the attempt is ended with `error` set, so it doesn't look running and block the company.
- `applications.location` snapshots one place name (the job's first location by name), not a joined list, per the no-lists rule; alternative: an application_locations child table; the job row keeps the full set.
- POST /applications/:id/cancel sets cancelledAt = endedAt = now (only if still running), then `queue.cancel('apply', { applicationId })` per Apply's #34; 204, or 409 if it already ended.
- POST /answers saves with `approved: true` (API.md: "Save an approved answer"); one answer per question per user, compared case-insensitively, so a second copy is a 409; alternative: upsert; assumption, not confirmed by Joey.
- `application_drafts` (app-ui #25 shape): answer/source/confidence nullable, saveToBank default false, indexed by applicationId, cascades with its application; no uniqueness on question yet (decided with draft-answers).
- Applications list: Needs you = appliedAt null and not dismissed, newest id first; Applied = submitted, newest appliedAt first. Cursor and sort use appliedAt rounded to milliseconds, since JS dates can't hold Postgres microseconds; `q` is a literal ILIKE on title or company; counts ignore `q`.
- `capUsed` on detail counts the user's submitted applications to the same companyId (match → job) with appliedAt inside companyCapDays, the same rule the apply cap check uses.
- draft-answers (Joey): verbatim reuse of an approved user_answers row only on an exact match after `normalizeQuestion` (lowercase, no punctuation, single spaces), and for select/radio only if it equals an option; similar saved Q&As (word_similarity ≥ 0.3, top 3) go to the LLM as examples, never reused as-is; sets user_answers.firstUsedAt on first reuse.
- draft-answers sends every new question to the LLM in one call (Apply allows 180 s per request), with work history and skills only; salary and EEO answers are never sent; the LLM may only say medium or low confidence (high is for the bank).
- Repeat draft-answers calls insert new questions only and return existing drafts unchanged (Joey); a question repeated within one request is drafted once.
- Unanswerable (model down, unreadable reply, no answer, or not one of the options) = answer null, source null, confidence low, stored as Needs you (Joey); `draftAnswersResponseSchema` answer and source are now nullable.
- saveToBank defaults true for llm drafts, false for answerBank ones (Joey).
- To keep the nullable answer compiling, Apply's modeC.ts and screens.ts now skip null drafts (never filled); the Apply session owns the real handling (C → newQuestions handoff, B → wait for the user).
- Matches list order: listed salary first (salaryMin or salaryMax set, Q24), then score desc, then id desc; keyset cursor (base64url JSON of that key); the cursor score is cast to `real` so float rounding can't skip or repeat rows; alternative: offset paging; stable under inserts.
- No `state` on GET matches means all states; `counts` always covers the whole profile.
- PATCH /matches/:id can't change the state of an applied match (409) but can still vote; not-interested skips that jobId in all the user's profiles except applied matches; returns 204.
- dryRun result (Joey) sets endedAt only; the attempt then looks like an ended, unsubmitted attempt (in Needs you, no error, no handoff) and doesn't count toward the cap. Apply still has to send it (Apply session).
- Personal facts (Joey): questions are matched by whole question shapes (not single words) for salary, work authorization, sponsorship, authorized-without-sponsorship, start date, notice, relocation, commute and EEO; answered from user_questions (source answerBank, confidence high), else an exact approved saved answer, else null (Needs you); never the LLM or a similar saved answer. The model prompt also says to return null rather than guess any personal fact.
- "Authorized without sponsorship" (Joey): Yes only if workAuthorized is true and needsSponsorship false; No if either rules it out; else Needs you.
- Saved work-authorization facts cover the US only (Joey): an authorization or sponsorship question naming any other place ("in Canada", "in the country where this job is located") is Needs you unless an exact saved answer exists. Alternative: a country list; rejected because the seeded locations hold only four countries.
- Citizenship (Joey): "Are you a US citizen?" is a personal question with no saved fact: exact saved answer or Needs you, never the model.
- Commute (Joey): canCommute answers only when no place is named or the place is near home. Near = inside the home's metro (or city if no metro), found by name once and placed with location_ancestors; a state, country or unknown place is Needs you. Alternative: distance by coordinates; rejected, locations have none.
- A commute place matching several locations counts as near if any of them is (Joey). "New York" also matches the city "New York City" (Fetch's rule: a city named "X City" answers to "X"), so "our New York office" is near a Brooklyn home.
- Current salary and pronouns are never filled from desiredSalary or gender (Joey): exact saved answer or Needs you.
- Fact select/radio options are mapped by rules checked in order (declined and "not" first), so "Female" never matches "Male" and "not a protected veteran" never matches "protected veteran"; a free-text fact (salary, start date, notice) against options that don't contain it is null. Salary is sent as plain digits, notice as "N days".
- Fact classification splits on punctuation ("Race/Ethnicity" → two words); bank matching keeps `normalizeQuestion`, which drops punctuation so "U.S." still equals "US".
- Contact questions (Joey): name, first/last name, email, phone, LinkedIn, GitHub, postal code and location are filled from users (location = home location plus its nearest state, else country, via location_ancestors), else an exact saved answer, else Needs you; never the LLM. Matched by anchored label shapes ("Email", "What is your email address"), so "Which email clients have you supported?" is an ordinary question.
- Assumption (unconfirmed): first name = first word of fullName, last name = the rest; a one-word fullName leaves last name as Needs you. Alternative: separate firstName/lastName columns on users.
- Preferred name is never filled from fullName: exact saved answer or Needs you.
- CORS is a ~20-line onRequest hook (core/cors.ts) instead of @fastify/cors, to avoid a new dependency; allowed origins are the two Expo web dev URLs, hardcoded. Writes and preflights from any other Origin (including "null") get 403, so a web page can't drive the localhost API; requests without Origin pass.
- Watched companies (Joey asked for list/add/remove; shape mine, in shared): POST takes `{ companyId }` or `{ name }`, since a company only exists once jobs are fetched and jobs need a board; a name matches an existing company case-insensitively. Alternative: a separate POST /companies; rejected as one more call for the same step.
- Boards are limited to Greenhouse, Lever and Ashby (Fetch's adapters, `boardSourceNames` in shared). Adding a board doesn't queue a fetch; the 6-hourly schedule picks it up.
- Anti-slop (Q31, Joey: regenerate once, then null): free-text LLM answers are checked for banned phrases, more than one em dash, generic openers ("As a…", "I'm excited…") and 4+ sentences within 3 words of each other; failures go back in one rewrite call listing each problem; still failing (or the rewrite call fails) → Needs you. Option answers aren't checked (they're the form's wording). The system prompt also asks for short answers, varied sentences, no em dashes.
- Screen 8 (app-ui #53): profile detail and exclusions/parse return exclusions as { id, name } lists (sorted by name; company sizes by label) via one `nameExclusions` helper; list items carry `locations`; `searchProfileDetailSchema` (ids) is removed from shared now that Core returns `searchProfileViewSchema`.
- PUT /search-profiles/:id validates every id first (400 before any write), then updates fields, titles, locations and exclusions in one transaction and queues one rescore. The per-part PUTs share the same check/write helpers and stay for now.

- Apply target (Joey): GET /internal/applications/:id adds source (sources.name), externalId and boardToken; boardToken is null with no board or more than one on the job's source, since boards aren't linked to jobs.

- Draft `required` (Joey): optional on the draft-answers request, stored on application_drafts (not null, default false), so a question Apply doesn't flag counts as optional. Alternative: nullable "unknown"; rejected, approve would then have to guess.
- Retry (Joey): a new applications row copying the old one's match, mode, resumeKey/resumeName, coverLetterKey and job snapshot, plus its drafts (answer, source, confidence, saveToBank); same cap and running checks as apply, under the same advisory lock. Retry keeps the old resume rather than the user's current one, since it resumes that attempt.
- Retry (Joey): sets dismissedAt on the old row in the same transaction that creates the new one, so only the new attempt shows in Needs you; the old row stays as history. Alternative: list only the latest attempt per match.
- Retry doesn't need the user's current resume (it reuses the attempt's); a closed job is still a 409.
- PATCH drafts edits only answer and saveToBank; source and confidence stay as drafted. Dismiss is a 409 once submitted.
- Approve (Joey): saveToBank upserts user_answers by lower(question), updating the existing answer (and marking it approved) instead of a 409; blank answers are sent as blank but never saved. Approved answers replace this attempt's earlier ones; then apply is re-sent for the same id (mode A's second pass), as Apply's walkA expects.
- Approve writes a row for every draft (Joey): the request's answer if it has the question (matched like the bank), else the stored draft, else ''. Questions the request adds beyond the drafts are kept too.
- Approve on an ended, unsubmitted attempt (Joey) creates a new mode A attempt like retry (same cap, closed-job and lock checks; old row dismissed) and saves the answers on it, in one transaction; approve always returns 202 with the list item. Mode A because only its second pass reads approved answers; an autopilot retry would refuse the user's edits (source isn't answerBank).


- Approve with a blank required answer (Joey) is a 400 naming the questions, and nothing is saved or sent. Alternative: send it and let the ATS reject it; rejected, that wastes an attempt.

- Lock order (Joey): every attempt-creating transaction takes the user's advisory lock before any row lock (approve now too), so approve and retry racing on one attempt serialize instead of deadlocking.
- Latest step (approved plan): applications.step/stepMessage/stepAt hold Apply's latest progress report, so SSE can send it on connect. Alternative: an events table; rejected, nothing reads the history.
- Approve on a running attempt (Joey): only mode A at step waitingForYou (mode B reports that step too); the same transaction clears the step, so a double click is a 409 rather than a second apply job. awaitingApproval sets waitingForYou.

- SSE (approved plan): an in-process hub (AttemptEvents) relays progress from the internal route to open streams; fine for one Core process in v1, needs Postgres LISTEN/NOTIFY or similar if Core ever runs as several. `ended` is its own typed event in shared and closes the stream. The stream writes to the raw response, so the CORS headers set in onRequest are copied onto it (Fastify skips its headers there).

- Cover letters (Joey): applications.coverLetterName holds the uploaded name (copied on retry like resumeName) and GET /internal/applications/:id returns coverLetterKey and coverLetterName; Apply doesn't attach the file yet. Each upload gets a fresh key, and a replaced letter is deleted only when no attempt still points at it, since retry shares the key.

- /me view (Joey, app-ui #80's contract): users.resumeUploadedAt is set on each upload; GET/PATCH /me and PUT /me/resume return meViewSchema (homeLocation { id, name, kind, path }, resumeName, resumeUploadedAt). Merging meSchema into meViewSchema is left to app-ui, as #80's comment says.

- Unclear (Joey; Apply's #117 first): one rule, `mayHaveSubmitted` (step submitting, or mode B at waitingForYou), decides when an ending is unclear, applied in SQL in the same UPDATE that ends the attempt, so cancel, dismiss and the sweeper agree and can't race Apply's step. Dismiss of a running attempt that this makes unclear returns 409 and leaves it in Needs you (alternative: dismiss it anyway; it would hide a possible submission). The same-job check on apply is separate from the cap and runs first. Resolve true keeps the reason in error; false replaces it with "You said this didn't go through" (Joey). List items carry status (from endedAt, mode and step in the query, not stored) and error, required in the shared schema; I added them there because #120 doesn't, and filled them in the app's mocks and two inline fixtures.

- Stalled-attempt sweep (Joey): Core sweeps at start and every 5 minutes for running attempts with no open apply job in pg-boss (created, retry or active), skipping mode A at waitingForYou; it ends them as unclear by the same mayHaveSubmitted rule, else failed ('Apply stopped before it finished'), and sends SSE ended. After the startup sweep, an attempt must be jobless on two sweeps in a row, because an attempt is inserted just before its job is sent (alternative: an applications.createdAt age check, which needs a column). JobQueue gains hasOpenJob. Only main.ts turns it on, so tests drive StalledSweep directly. It runs inside Core, so it waits for Core to start, and it ends an attempt at most about 10 minutes after Apply dies.
- Activity (Joey): table user_activity (user_ prefix: it belongs to a user), typed columns plus a display-only message; written through db/activity.ts `recordActivity(db, events, onError)`, which never throws, so a failed write can't fail an apply or a fetch. Fetch writes its own rows (one fetchRun/rescore row per affected user; one skipped row per search profile per run, with a count). Paged by id, newest first. I wrote the shared contract (activity.ts); app-ui builds the screen from it.

- Core's Activity writes: AttemptEvents (the SSE hub) also records an applyStep row per progress report (and waitingForYou on review) and an applyEnded row with the reason for each way an attempt ends (result, cancel, dismiss, failed queue send), so every place that emits to SSE also records. Messages live in one table (endedBecause) so they read the same everywhere. The write is awaited but can't throw.

## Stubs and limitations
- A filename cut at 200 chars can lose its extension; the stored key still has the real one.
- docs/diagrams/2-data-model.png is not re-rendered (same tooling gap as in NOTES.md); d2.mjs is current.
- Exclusions parse is tested with a fake LLM only; prompt quality with qwen3:4b is unverified.
- Answer search doesn't use the GIN trigram index (word_similarity with a custom threshold isn't indexable); fine at one user's scale.
- draft-answers is tested with a fake LLM only; drafting quality and the 180 s budget with qwen3:4b are unverified.
- The matches list doesn't hide duplicate jobs (`duplicateOf`) or closed ones; assumption: Fetch only matches canonical jobs.
- pgBossQueue "aborts a running apply when it is cancelled" failed once in a full run (163 s, 2026-12-27) and passed alone and on the next full run: likely flaky under load, not investigated yet.
- An unanswered optional EEO draft still returns null and shows in review as Needs you; Apply leaves optional ones blank, and approve sends '' for it.
- Fact detection matches known question shapes; an oddly worded fact question can still reach the model, which is told to return null for personal facts.
- company_boards and companies are shared by all users, so any user can add or remove a board; fine for one user in v1, needs an admin role or per-user ownership in v3.
- The anti-slop rules and thresholds are a first cut, untested against real qwen3:4b output; a rewrite adds a second LLM call inside Apply's 180 s draft budget.
- Apply's engine.modeB "never ticks an attestation" test timed out once in a full run (897 s, 2026-12-28) and passed alone (13 s) and on the next full run: likely flaky under load, not investigated.
- user_activity has no retention or pruning in v1; a few hundred rows a day for one user is fine.
