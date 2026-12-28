# Callback API (v1 draft)

Core Service is the only HTTP API. Fetch and Apply are queue workers with no endpoints. All routes are JSON under `/api/v1` and only ever touch the caller's own rows. In v1 there is no sign-in: Core listens on localhost only, one user is seeded, and an auth middleware stub sets that userId on every request. Real auth arrives in v3 by replacing the stub.

CORS: only the Expo web dev origin (`http://localhost:8081` or `http://127.0.0.1:8081`) gets CORS headers. A write (POST, PUT, PATCH, DELETE) or preflight carrying any other `Origin` gets 403; requests with no `Origin` (the native app, Apply, curl) are unaffected.

Table prefixes: `user_` = belongs to a user, `sp_` = belongs to a search profile, `sp_exc_` = a search profile's dealbreaker (exclusion).

## Me
| Method | Path | What it does |
|---|---|---|
| GET | /me | Current user (users row), plus `homeLocation` ({ id, name, kind, path } or null), `resumeName` and `resumeUploadedAt` (null until a resume is uploaded), and `onboardedAt` (null until onboarding is finished) |
| PATCH | /me | Update contact, homeLocationId, links, and settings (company cap, default mode, autopilot, skipCoverLetter); `onboarded: true` sets onboardedAt to now if it's empty and otherwise leaves it alone. Returns the same body as GET /me |

Auth routes (/auth/signup, /auth/login, /auth/logout) are deferred to v3.

## Profile (about you)
| Method | Path | What it does |
|---|---|---|
| GET / PUT | /me/questions | user_questions (plain in v1, field encryption in v3) |
| PUT | /me/resume | Upload resume (multipart) → Blob Storage, sets resumeKey, resumeName and resumeUploadedAt; returns the same body as GET /me |
| GET | /me/resume | Download resume |
| POST | /me/resume/parse | LLM reads the uploaded resume and returns proposed Basics, skills, experience, education for the user to confirm |
| POST | /me/linkedin-import | Upload LinkedIn's data-export ZIP (multipart, 25 MB max; each CSV read is capped at 2 MB unzipped) → the same proposals as resume parse, plus `homeLocation` ({ id, name, kind, path }, as GET /locations returns it) when Profile.csv's place matches exactly one location (else null). Reads Profile, Email Addresses, PhoneNumbers, Positions, Education and Skills; nothing else is opened and the ZIP isn't stored. A month or year alone becomes its first day; unreadable rows count in `dropped`. Nothing is saved. 400 if it isn't a ZIP or has no Profile.csv, 413 if too large |
| GET / POST | /me/skills | List / add user_skills (skillId or new name, years); posting a skill you already have updates its years |
| DELETE | /me/skills/:skillId | Remove a skill |
| GET / POST | /me/work-history | List / add user_work_history |
| PATCH / DELETE | /me/work-history/:id | Edit / remove |
| GET / POST | /me/education | List / add user_education |
| PATCH / DELETE | /me/education/:id | Edit / remove |

## Search profiles
| Method | Path | What it does |
|---|---|---|
| GET / POST | /search-profiles | List (an array; each item carries `locations` in the detail's shape) / create (queues a fetch for the new profile) |
| GET / PATCH / DELETE | /search-profiles/:id | Read (with children) / edit (saving queues a rescore; Fetch re-ranks) / delete (409 if it has applications) |
| PUT | /search-profiles/:id | Save: replaces the whole profile (fields, `jobTitles`, `locationIds`, `exclusions` as ids) in one transaction and queues one rescore; returns the detail |
| PUT | /search-profiles/:id/job-titles | Replace sp_job_titles |
| PUT | /search-profiles/:id/locations | Replace sp_locations (locationIds) |
| PUT | /search-profiles/:id/exclusions | Replace all sp_exc_* lists in one call: keywords, companyIds, skillIds, marketIds, companySizeIds, sourceIds |
| POST | /search-profiles/:id/exclusions/parse | Plain-English dealbreakers → LLM → proposed exclusions in the detail's named shape (not saved; the client saves with PUT) |
| POST | /search-profiles/:id/refresh | Queue a fetch now (pg-boss) |

Search profile detail (GET /search-profiles/:id, and the body POST and PUT return): the profile fields plus `jobTitles`, `locations`, and `exclusions` as { keywords, companies, skills, markets, companySizes, sources }. Keywords are strings; the rest are lists of { id, name } (company sizes use their label). Writes still take ids.

## Picklists (read-only)
| Method | Path | What it does |
|---|---|---|
| GET | /skills?q= | Search skills |
| GET | /locations?q= | Search locations (any level: region, country, state, city, borough, neighborhood), with parent path for display |
| GET | /companies?q= | Search companies |
| GET | /markets, /company-sizes, /sources | Full lists |

## Watched companies and boards (what Fetch fetches)

Fetch pulls jobs only from companies a user watches that have at least one board. Shapes are in `packages/shared/src/watchedCompanies.ts`.

| Method | Path | Purpose |
|---|---|---|
| GET | /me/watched-companies | `[{ id, name, boards: [{ sourceId, sourceName, boardToken }] }]`, by name |
| POST | /me/watched-companies | `{ companyId }` or `{ name }` (an existing company is reused, case-insensitive; else created) → 201 the watched company; 404 unknown id, 409 already watched |
| DELETE | /me/watched-companies/:companyId | Stop watching (the company and its boards stay) → 204; 404 if not watched |
| POST | /companies/:id/boards | `{ sourceId, boardToken }` → 201 the board. Only Greenhouse, Lever and Ashby have boards (else 400); token is letters, digits, `.`, `-`, `_`; 409 if that source's token is already a board (of any company) |
| DELETE | /companies/:id/boards/:sourceId/:boardToken | Remove a board → 204; 404 if missing |

## Matches (jobs found for you)
| Method | Path | What it does |
|---|---|---|
| GET | /search-profiles/:id/matches?state=&cursor= | Ranked matches with job + company, plus `counts` { new, saved, skipped, applied } for the whole profile |
| GET | /matches/:id | One match with full job details |
| PATCH | /matches/:id | Vote (+1 / -1), or state (skipped, saved) |
| POST | /matches/:id/not-interested | Skip this job in all your search profiles |

## Applications
| Method | Path | What it does |
|---|---|---|
| POST | /matches/:id/apply | Create application, enqueue apply job (mode A / B / C, default users.defaultMode) → 201 with the application list item (`applicationListItemSchema`). 409 if: no resume, job closed, an attempt at that company is running, or the company cap is reached (submitted attempts, plus unclear ones counted from endedAt), or the same job (from any search profile) already has a submitted or unclear attempt |
| GET | /applications?tab=needsYou\|applied&q=&cursor= | List: title, company, mode, status (worked out, not stored: `stopped` once endedAt is set, `waitingForReview` for mode A at step waitingForYou, else `running`), handoff, error (why it stopped), appliedAt, location, salaryMin/Max, unansweredDrafts (blank required drafts only). `needsYou` = not yet submitted (appliedAt null) and not dismissed; `applied` (default) = submitted, newest first. `q` matches title or company name, case-insensitive. Response has `counts` { needsYou, applied } across all tabs, ignoring `q` |
| GET | /applications/:id | Detail: job as applied, answers sent, `resumeName` (original filename), `capUsed` (submitted applications to the same company, by companyId through match → job, within the user's cap window). While `appliedAt` is null it also returns `drafts` from application_drafts: { id, question, answer (null = needs you), source (answerBank \| llm \| null), confidence (high \| medium \| low \| null), saveToBank } |
| GET | /applications/:id/events | SSE: live progress from Apply. `event: progress` carries `{ step, message, at }` (`progressEventSchema`; `step` is one of opening, reading, drafting, waitingForYou, submitting); the latest step is sent as soon as the app connects, so a reload still shows it. `event: ended` carries `{ at }` (`endedEventSchema`) and is sent however the attempt ends (result, cancel, dismiss, failed queue send), straight away if it already has; the stream then closes. A `: keep-alive` comment every 15 s |
| PUT | /applications/:id/cover-letter | Upload a cover letter for this application (multipart, one PDF or DOCX, 10 MB max), sets coverLetterKey and coverLetterName → 204. A replaced letter is deleted only if no other attempt uses it (retry copies it). 409 once submitted, 415 for other file types |
| PATCH | /applications/:id/drafts/:draftId | Save for later: { answer?, saveToBank? } updates one application_drafts row (a blank answer is stored as null, i.e. needs you); returns the updated draft. 409 once appliedAt is set |
| POST | /applications/:id/approve | Review mode: `{ answers: [{ question, answer, saveToBank }] }` replaces this attempt's application_answers, with a row for every draft (the request's answer, else the stored draft, else ''); each non-blank answer with saveToBank is saved to user_answers (approved), updating an existing answer for the same question (case-insensitive) rather than adding one; then re-sends apply so Apply's mode A fills and submits. A running attempt is accepted only in mode A at step waitingForYou; approve clears the step, so a second click is a 409. If the attempt has ended unsubmitted (e.g. a newQuestions handoff), the answers go on a new mode A attempt created as retry does (old one dismissed). 202 with the list item (its id may be new). 400 if a required draft's answer is blank. 409 once submitted, or while the attempt is unclear |
| POST | /applications/:id/cancel | Stop a queued or running apply: sets cancelledAt and endedAt, cancels the pg-boss job → 204; 409 if it already ended. If Submit may already have been clicked (step submitting, or mode B at waitingForYou) it ends as the unclear handoff, with the reason in error |
| POST | /applications/:id/retry | Needs you → Resume: creates a new application row (same match, mode, resume, cover letter and job snapshot), copies its drafts, sets the old row's dismissedAt (it stays as history) and sends apply for the new id. 409 if the old attempt is still running or was submitted, if another attempt at that company is running, or at the company cap, or while it is unclear. 202 with the new list item |
| POST | /applications/:id/dismiss | Sets dismissedAt, so it leaves Needs you; a running attempt is cancelled first (cancelledAt, endedAt, pg-boss cancel). 204; repeat dismisses are no-ops; 409 once submitted or while unclear (including a running attempt the cancel just made unclear, which stays in Needs you) |
| POST | /applications/:id/resolve | `{ submitted }` settles an unclear attempt. true: appliedAt = endedAt, handoff cleared, match marked applied. false: handoff cleared, endedAt kept, error set to "You said this didn't go through", so retry works again. 200 with the list item; 409 if the attempt isn't unclear |
| GET | /applications/:id/resume | Download the resume this attempt used, under its uploaded name (Content-Disposition with an ASCII fallback and the UTF-8 name). 404 if the file is gone |

Core also sweeps at start and every 5 minutes for running attempts with no live apply job (Apply crashed). It ends each one as unclear if Submit may have been clicked (step submitting, or mode B at waitingForYou), otherwise as failed. Mode A attempts waiting for review are left alone.

## Answers (your answer bank, user_answers)
| Method | Path | What it does |
|---|---|---|
| GET | /answers?q=&cursor=&limit= | `{ items, nextCursor }` of saved answers, each with `createdAt`. Newest first; with `q`, matches questions and answers (trigram plus substring) ordered by relevance. Unapproved answers are listed too (`approved: false`) |
| POST | /answers | Save an approved answer; returns it with `createdAt` |
| PATCH / DELETE | /answers/:id | Edit / remove; `PATCH { approved: true }` approves one. PATCH returns the answer with `createdAt` |

## Activity (what the workers did and why)

| Method | Path | Notes |
|---|---|---|
| GET | /activity?kind=&cursor=&limit= | Newest first (`activityPageSchema`). Each item: `kind` (fetchRun, rescore, dailyPick, skipped, applyStep, applyEnded), `message` (the why, for display), `count` (jobs in that run, or null), `step`, `handoff`, the ids it points at (applicationId, searchProfileId, jobId, sourceId) and their display names (jobTitle, companyName, searchProfileName, sourceName). `skipped` is one row per search profile per run, with a count. Rows come from user_activity, written through `recordActivity`: Core writes applyStep for each progress report and applyEnded with the reason for each way an attempt ends (result, cancel, dismiss, failed queue send); Fetch writes its own runs; a failed write is logged and never fails the work |

## Internal (Apply Service → Core, service token, not public)
Every /internal/* request carries `Authorization: Bearer <CORE_SERVICE_TOKEN>`. Core compares it in constant time (`crypto.timingSafeEqual`) and refuses any /internal/* request without the right token (401), and refuses to serve /internal/* at all if the token isn't configured.

| Method | Path | What it does |
|---|---|---|
| GET | /internal/applications/:id | `{ mode, url, resumeKey, resumeName, autopilot, source, externalId, boardToken }` (`applyTargetSchema`): what the Apply worker needs to start; `resumeName` is the uploaded file name (null if unknown), `autopilot` the user's setting; `source` and `externalId` say where the job came from; `boardToken` is the company's board on that source, null if it has none or more than one; `coverLetterKey` and `coverLetterName` are this attempt's cover letter (null if none) |
| GET | /internal/applications/:id/answers | `{ appliedAt, answers: [{ question, answer }] }` from application_answers (Core writes them on approve). Mode A: answers present and appliedAt null → approved pass; no answers → review pass |
| POST | /internal/applications/:id/draft-answers | Form questions (with options for select/radio, and `required` as the form marks it; left out = optional) in → one draft per question, in order. A saved answer is reused word for word only on an exact match (ignoring case, whitespace, punctuation) → source answerBank, confidence high; otherwise the LLM drafts (source llm, confidence medium or low); a free-text draft that fails the anti-slop check (Q31) is rewritten once, then becomes null. `answer` and `source` are null (confidence low) when Core can't answer: "Needs you". Writes new questions to application_drafts; repeat calls return existing drafts unchanged. 409 once the attempt has ended |
| POST | /internal/applications/:id/progress | Apply reports a step `{ step, message, at }` (opening \| reading \| drafting \| waitingForYou \| submitting); Core stores it as the attempt's latest step and fans it out over SSE. 204; 409 once the attempt has ended |
| POST | /internal/applications/:id/result | Submitted / failed / handoff (login, newQuestions, unsupported) / awaitingApproval (mode A drafts ready for review: keeps the attempt running and sets its step to waitingForYou) / dryRun (stopped before the final Submit: sets endedAt only, so the attempt stops blocking its company and isn't counted as submitted) |

## Decisions
- Auth: none in v1 (local, single user, localhost only). v3 adds email + password first, then magic link as a second option; both sit on the same users row.
- Apply reports progress and results through Core's internal routes (one writer per table); Core relays progress to the client over SSE.
- Pagination: cursor-based everywhere (`?cursor=&limit=`, response has `nextCursor`).
- Request/response bodies: defined as Zod schemas in code when we build it; these docs are generated from them so they can't drift.
