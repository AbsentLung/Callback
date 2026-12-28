# App UI notes

Decision log for the app (apps/app) and its shared contracts. One line each: decision; alternative; trade-off. Moved here from the root NOTES.md on 2026-12-27; add new entries here, not to NOTES.md.

## Decisions
- `npm run dev:real` runs Core and the web app with MSW off (`EXPO_PUBLIC_API_MOCKS=off`); plain `npm run dev` keeps the mocks; alternative: a runtime toggle; an env var at build time keeps the worker out of the real-Core bundle path. Mismatches found are in notes/app-ui-vs-core.md.
- Retry opens the new attempt's id from the response (Joey: Core returns a new application); the mock creates a new row and, assumed, dismisses the old one.
- Search profiles contract (Joey, 2026-12-27): `GET /search-profiles/:id` and `POST …/exclusions/parse` return exclusions as named lists (`namedExclusionsSchema`; sizes use their label, keywords stay strings); list items carry `locations`; `PUT /search-profiles/:id` saves the whole profile in one transaction with one rescore, with `jobTitles` named as in the view (Joey); per-list PUTs stay for now (`PUT …/job-titles` keeps its `titles` body).
- New schema names (`searchProfileViewSchema`, `searchProfileListItemSchema`) instead of reshaping `searchProfileDetailSchema` and `searchProfileSchema`, which Core's code returns today; changing them in place would break main's typecheck before Core switches. The old detail schema is marked for removal.
- `GET /search-profiles` is an array (what Core returns), not a cursor page as the app's mock assumed.
- Search profile Save sends one `PUT /search-profiles/:id` built from the whole draft (names → ids).
- New profile posts `{ name: 'New profile', salaryFloor: 0 }` (both required) and opens it; the user renames it in the form (Joey OK'd).
- Location chips read "place · nearest parent" from `path[0]`; places are picked only from `/locations?q=` results, never typed free-form.
- Salary inputs keep digits only and show "$180,000"; a blank floor saves as 0, a blank ceiling as null.
- Interpret adds its proposals to the chips already there (union by id, keywords deduped) and saves nothing; alternative: replace the lists; adding never loses a hand-picked chip, and any chip can be removed before Save.
- Markets, company sizes and sources are picked from full lists (`/markets`, `/company-sizes`, `/sources`, cached for the session); companies and skills are searched (`/companies?q=`, `/skills?q=`).
- One `SearchDropdown` serves places, companies and skills; each caller owns its text and query.
- List pages carry `counts` for every tab (matches: new/saved/skipped/applied per search profile; applications: needsYou/applied), and `GET /applications` takes `?tab=needsYou|applied` (default applied), approved by Joey; alternative: a separate counts endpoint; one request fills both the list and the tab labels.
- Review drafts live in their own table, application_drafts (Joey): application_answers keeps only what was sent. `GET /applications/:id` returns `drafts` while `appliedAt` is null; a null answer means "Needs you". Core builds the table and d2.mjs; shared has the schema (`applicationDraftSchema`, `draftSources`, `confidences`).
- Apply progress steps are the shared `applySteps` enum: opening, reading, drafting, waitingForYou, submitting (Joey); SSE events carry one of them in `step`.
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

## Stubs and limitations
- Mock Interpret is a stand-in for the LLM: it matches picklist names in the text and reads "over 1,000" as enterprise; it never proposes keywords.
- Search profile editing has no unsaved-changes warning: switching profiles drops the draft.
- No delete button for search profiles (not in the wireframe), though Core has DELETE.
- App UI runs only against MSW mocks; no screen has talked to the real Core yet. Core will also need CORS for the Expo web origin.
- MSW mock list endpoints ignore `cursor`/`limit` and return `nextCursor: null`, except the matches list, whose mock cursor is a plain offset.
- The settings route is a placeholder until its screen PR lands.
- Apply review: the resume row shows `resumeName` ("from your profile" when null); cover letter uploads via expo-document-picker (Joey approved) as multipart `PUT /applications/:id/cover-letter`, field `file`, PDF or Word only; the alternative, a hidden <input type=file>, would be web only.
- Cover-letter PUT response and size limit aren't specified; the app relies on 2xx and doesn't cap size. Native reads the picked uri into a Blob with fetch (untested on device).
- Tests mock expo-document-picker (jest.mock), since the OS file dialog can't run in Jest.
- `api()` sends the JSON content-type only for string bodies, so FormData gets fetch's multipart boundary.
- Save for later sends `PATCH /applications/:id/drafts/:draftId { answer?, saveToBank? }` (Joey) for each changed draft, only the changed fields, in parallel; the alternative, one bulk PUT, would mean a second route shape. A blank answer is stored as null (needs you). Core builds the route; mocked here.
- Applications contract (Joey, 2026-12-27): list items add location, salaryMin/Max and unansweredDrafts; `?q=` matches title or companyName case-insensitively and counts ignore it; detail adds `resumeName` (Core adds it to users and applications) and `capUsed` (submitted applications to the same companyId within the cap window); `POST /applications/:id/retry` (409 if capped or already running) and `POST /applications/:id/dismiss` (sets applications.dismissedAt, cancels a running attempt). Needs you = appliedAt null and not dismissed. Core builds the routes and columns.
- Retry is named /retry, not /resume, because GET /applications/:id/resume already downloads the resume file.
- Mock capUsed matches by company name (the mock has no companyId); Core counts by companyId.
- Applications tab lives in the URL (`?tab=`), so the top bar's Needs you link opens it; alternative: local state; one source of truth for the tab.
- Applications search queries on every keystroke (no debounce); alternative: a debounce timer; Core is local, keepPreviousData avoids flicker, and fake timers in tests would need advancing.
- Applications on a narrow screen: tapping a row swaps the list for the detail with "← Back to applications" (no separate route); alternative: an /applications/[id] route like matches; less code, but a detail can't be linked to directly.
- The cap banner shows on every application ("X: n of max in the last d days"), not only near the cap; matches the wireframe.
- Resume download opens `GET /applications/:id/resume` in a new tab; under MSW it doesn't work (a new tab to Core's origin isn't intercepted by the service worker).
- Needs you → Resume: handoff null or newQuestions opens the review (/apply/:id), since drafts are waiting; login or unsupported calls `POST /retry`, then opens /apply/:id to show progress. Retry and cap errors show above the list.
- Mock retry can only refuse on the cap (the mock has no running state), so the "already running" 409 isn't exercised.
- Apply progress SSE is web only: React Native has no built-in EventSource, and a polyfill would be a new dependency. Native shows the step from page state only.
- Core doesn't replay past steps, so a review opened after the fact starts the tracker at "Waiting for you" (assumed; drafts present means Apply already stopped there).
- Mock SSE handler is registered in the browser worker only (MSW's sse() needs EventSource, which Jest's Node lacks); screen tests set the step locally after approve, and `subscribeToProgress` has its own unit test with a fake EventSource.
- Approve and cancel responses aren't specified; the app only relies on 2xx. Mock approve returns 202 and pushes one "submitting" step; mock cancel deletes the application and its drafts.
- The detail pane has no Requirements section: jobs store one `summary`, not separate requirements.
- The wireframe's grey "possible" card (e.g. location unclear) isn't shown: no API field says a match is uncertain.
- Salaries are always shown with `$`; `jobs.currency` is ignored for now.
- MSW mock errors copy Core's `{ error }` shape (400 adds `issues`).
- MSW mock company cap is hardcoded (Plaid is "at the cap"), not counted from applications.
