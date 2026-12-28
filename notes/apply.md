# Apply Service notes

Decision log for packages/server/src/apply. One line each: decision; alternative; trade-off.

## Decisions
- Apply mode A walks the form filling drafts (required fields block Next), records every question, stops before Submit; after approval it walks again with the approved answers (Joey); alternative: read all screens up front; impossible on real multi-step forms.
- Mode B with dry run off stops on the final screen for Joey to click Submit; modes A (after approval) and C submit themselves (Joey).
- Mode A picks its pass from GET /internal/applications/:id/answers (Joey): approved answers present with appliedAt null = approved pass, none = review pass; Core writes them into application_answers on approve and implements the route (core-api); alternative: answers in the queue payload; keeps answers out of pg-boss.
- Company cap is checked only by Core at enqueue time (Joey); alternative: internal cap route re-checked by Apply; small race if two applies are queued at once.
- Playwright is a runtime dependency of @callback/server (Apply drives Chromium in production); browsers come from `npx playwright install chromium`.
- Fake ATS is a Fastify app in src/apply/fakeAts with in-memory sessions; form bodies parsed with Node's `Request.formData()`; alternative: @fastify/multipart + @fastify/formbody; no new dependency.
- Fake ATS variants: standard, captcha, login, unsupported (a required custom listbox); its CAPTCHA widget is a stand-in a human clicks, Apply never touches it.
- Apply reads forms from the DOM (labels, `for`, aria-labelledby, fieldset legend) with no per-ATS adapters yet; alternative: Greenhouse/Lever/Ashby-specific readers first; one generic path tested on the fake ATS, adapters can come when real forms break it.
- Screen change is detected by heading + field names (a "fingerprint"), not URL or navigation events; alternative: wait for navigation; also works for single-page forms, but two screens with the same heading and fields would look the same.
- In-page reader is sent to Playwright as source text with a no-op `__name`; alternative: plain function; tsx's keepNames breaks a plain function in the browser (verified).
- Apply reaches Core only through a `CoreClient` interface (draftAnswers, progress, result); tests use `MemoryCoreClient`, the worker uses `HttpCoreClient`.
- Added optional `options` to the draft-answers request; alternative: Apply maps free-text drafts onto options itself; Core can't draft a valid select/radio answer without the choices.
- Exported `ApplyMode` and `Handoff` types from @callback/shared next to their schemas.
- `APPLY_DRY_RUN` defaults to true and only the exact value `false` turns it off; anything else fails config validation.
- Dry run sends Core a `dryRun` result (#63), so the attempt ends (endedAt set, appliedAt null, no handoff); alternative: progress only, no result; that left the attempt open forever (audit).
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
- `ApplyContext.autopilot` unset falls back to `answeredOnly` (the stricter bar); the worker passes the user's setting from GET /internal/applications/:id.
- Attestation checkboxes (label says agree, certify, attest, acknowledge, consent, confirm, declare, affirm, authorize, understand, have read) are ticked only from an answer-bank answer, never a generated draft, in every mode (review); alternative: trust high-confidence drafts; a model must never certify something for the user. Detection is by label, so an oddly worded attestation could slip past.
- Mode B final screen: if the user never clicks Submit, the result is failed "Timed out waiting for you to Submit", not a handoff (review).
- Progress steps are typed: opening | reading | drafting | waitingForYou | submitting, message free text (Joey). They come from the shared `applySteps` / `ApplyStep` in @callback/shared; `awaitingApproval` and `dryRun` are outcomes, not steps.
- Apply-click step (Joey): if the first page has no form, follow one visible link or button named exactly like "Apply" / "Apply now" / "Apply for this job" on the same site, at most once; still no form = handoff `unsupported`. Links are opened with goto (so target=_blank can't open a popup); off-site links are never followed.
- "Same site" compares the last two hostname labels; alternative: a public-suffix list; no new dependency, but two different sites under e.g. co.uk would count as one.
- Apply jobs are sent with retryLimit 0, expireInSeconds 7200 and heartbeatSeconds 10, set per job because pg-boss can't change an existing queue's heartbeat; alternative: queue options; existing dev databases already have the `apply` queue.
- `JobQueue.cancel(name, match)` cancels queued or running jobs whose payload contains `match` (pg-boss findJobs + cancel); a running apply sees its job signal abort at the next heartbeat (about 5 s). Core's POST /applications/:id/cancel calls `queue.cancel('apply', { applicationId })`.
- Worker handlers get `{ signal }` as a second argument; existing one-argument handlers are unaffected.
- Apply reaches Core with `HttpCoreClient` on CORE_URL (default 127.0.0.1:CORE_PORT) with `Authorization: Bearer CORE_SERVICE_TOKEN` (Joey); Core must compare it in constant time and refuse /internal/* without it (in API.md for core-api).
- GET /internal/applications/:id returns `{ mode, url, resumeKey, resumeName, autopilot }` (Joey; `resumeName` nullable), documented for core-api; Apply reads the resume straight from blob storage, read-only.
- HttpCoreClient checks every request and response with the shared schemas, and refuses drafts that don't line up one-to-one with the questions asked (drafts are matched to fields by position).
- CORE_SERVICE_TOKEN is optional in config (Core/Fetch don't all need it) but must be 32+ characters when set; the Apply worker refuses to start without it.
- Apply worker (`npm run dev:apply`): one `apply` job at a time (pg-boss defaults: batch 1, concurrency 1), because the one persistent Chromium profile (APPLY_PROFILE_DIR, default data/browser-profile) can only be open once; visible window for mode B, headless for A and C.
- The worker copies the resume blob to a temp file named from `resumeName` (Joey; the key is a UUID), sanitized: path stripped, accents folded, anything outside letters, digits, space and `._()-` replaced, stem capped at 100 chars; falls back to `resume.<ext of key>`. Deleted after the attempt; the blob is read before the temp folder is made, so a missing resume leaves nothing behind.
- On cancel the worker closes the browser and reports failed "Cancelled"; any failure before the engine starts (Core unreachable, missing resume, launch or page load) is reported as failed and the job still completes, so pg-boss never retries an apply.
- The worker refuses to start without CORE_SERVICE_TOKEN; an empty `CORE_SERVICE_TOKEN=` counts as unset.
- A null draft (Core's "Needs you", #54) is never filled. When it's required: mode B waits for the user in the browser, mode A stops the review pass with awaitingApproval and lists it in the progress message, mode C hands off `newQuestions` with a progress message naming it (Joey); optional null drafts are left blank. Alternative: treat null like an empty string; that hid why the run stopped.
- A generated attestation draft is turned into a null draft, so it shows up as Needs you like any question Core couldn't answer; alternative: an empty answer; same form result, but the user wouldn't see why it's unticked.
- Needs you is told to the app only through the `waitingForYou` progress message ("Needs you: <labels>"); the review screen's list comes from Core's null rows in application_drafts. Alternative: a typed list in the result; would need a schema change in shared.
- ATS recordings (Q35, Joey): one logged-out public posting per ATS, one visit each, never submitted (GitLab on Greenhouse, Palantir on Lever, Ramp on Ashby). Full HARs, rendered pages and API responses stay in the gitignored src/apply/ats/recordings/; the repo is public.
- Committed fixtures are trimmed by `npm run ats:record -w @callback/server` (`-- --trim` rebuilds them offline): form HTML without scripts, styles, captcha widgets or hidden session inputs; Greenhouse's questions JSON and Ashby's ApiJobPosting response without descriptions; Lever card templates keep only question keys (they also carry an account id, a `secret` and editor ids). A test fails if any fixture holds scripts, captcha, tokens, secrets or account ids.
- Option lists in fixtures are cut to 40 (countries, universities); alternative: full lists; the Lever fixture alone was 1.2 MB.
- The recorder aborts every non-GET request except Ashby GraphQL whose query starts with `query`; alternative: an allowlist of operation names; the query/mutation check is exact and doesn't need updating when Ashby adds operations.
- The HAR replay test is optional and local: it skips when recordings/ is missing (as in CI) and otherwise checks the committed fixture still has the recording's field names.
- The form area is the page's `<form>` tags, else `[role=form]`, else the nearest container of fields and the visible Submit/Next/Continue button (Ashby has no `<form>`). The reader marks it `data-callback-form` so the filler and button clicks stay inside it; alternative: whole-page lookups; a footer newsletter field named `email` would be filled.
- Fields are keyed by `name`, else `id` (Greenhouse's inputs have no name); `aria-required="true"` counts as required. The resume input is matched by label, name or id (Greenhouse labels it "Attach").
- Comboboxes, listboxes and Yes/No button groups (`[role=group]` of `aria-pressed` buttons) are reported as `unsupported` and their inner inputs skipped, until the custom-dropdown support lands; alternative: read them as text; typing into a react-select only filters it.

## Stubs and limitations
- Generic form reader only knows native inputs; custom widgets (role=listbox etc.) are reported as `unsupported`, and only a field labelled resume/CV gets a file.
- Core's internal routes (GET /internal/applications/:id and /answers, draft-answers, progress, result) and the token check are documented but not built yet (core-api); until then `npm run dev:apply` starts but every job fails at its first Core call. The worker is tested only against MemoryCoreClient and a stub Core server.
- docker-compose still doesn't run the Apply Service; mode B needs a visible browser on the Mac anyway.
- Ashby autosaves while you fill: typing into its form sends `ApiSetFormValue` mutations to Ashby before any Submit, so a dry run on a real Ashby page still sends the filled values. The recorder blocks them; the Apply engine doesn't yet.
- The first Ashby recording blocked `ApiOrganizationFromHostedJobsPageName` (an over-strict filter, since fixed), so that HAR lacks it; the page rendered the form anyway.
- Lever's location field suggests places as you type; the suggestions never loaded in the offline replay, so only its plain required text input is known.
- On Lever the DOM labels are poor: card questions read with empty labels, labels pick up help text, and a multi-select card reads as one checkbox. The Lever reader (from its card templates) is meant to fix this.
- Ashby's consent radios (SMS/WhatsApp) read without a label; their labels sit outside the inputs.
- With no `<form>` tag, a page whose only Submit button belongs to something else (say a newsletter box) would be taken for the application form.
