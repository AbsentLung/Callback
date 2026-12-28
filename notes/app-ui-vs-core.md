# App vs real Core

Every call the app makes, checked against Core on main (`df172a1`, 2026-12-27) by reading its routes and by calling them against a freshly seeded database. Run the app against real Core with `npm run dev:real` (MSW off).

## Blocking the browser
- **CORS**: the OPTIONS preflight returns 404 and responses carry no `Access-Control-Allow-Origin`, so Expo web (another origin) can't call Core at all. Core is adding it.

## Built, but the shape differs from the contract
- **POST /matches/:id/apply** returns `201 { id }`; the app parses the list item (`applicationListItemSchema`), so the apply starts but the app shows an error and doesn't open the review. Core is changing it to return the list item.
- **GET /search-profiles**: items have no `locations` (#53).
- **GET and POST /search-profiles/:id**: exclusions are ids (`companyIds`, …), not named lists (#53, `searchProfileViewSchema`).
- **POST /search-profiles/:id/exclusions/parse**: returns ids, not named lists (#53, from reading `exclusionsParse.ts`; not called, it needs the LLM).

## The app calls it, but main has no route (404)
- **GET /search-profiles/:id/matches**, **GET /matches/:id**, **PATCH /matches/:id**: in Core's open PR #47. Its shapes match the app's schemas (page with `counts`, detail with `job.summary`, PATCH returns the match).
- **PUT /search-profiles/:id**: whole-profile save (#53).
- **GET /applications/:id/events**: SSE progress (and the internal `/progress` route that feeds it).
- **PATCH /applications/:id/drafts/:draftId**: Save for later (#31).
- **POST /applications/:id/approve**.
- **POST /applications/:id/retry**: will return the new attempt; the app opens that id.
- **POST /applications/:id/dismiss**.
- **PUT /applications/:id/cover-letter**: multipart, field `file`.
- **GET /applications/:id/resume**: the detail pane's download link.

## Contract ahead of Core
- `GET /applications/:id` drafts don't include `required` yet (Core stores it and checks it on approve).
- `POST /applications/:id/approve` returns 202 with no body; the contract now says the list item.

## Matches the app
- GET /me; GET /applications (tabs, `q`, cursor, counts); GET /applications/:id (drafts, capUsed, resumeName); POST /applications/:id/cancel (204); POST /search-profiles/:id/refresh (202, empty body); GET /markets, /company-sizes, /sources, /locations?q=, /companies?q=, /skills?q= (arrays); errors as `{ error }` with `issues` on 400.
- Unknown routes answer with Fastify's `{ message, error: "Not Found", statusCode }`, so the app shows "Not Found".

## Fixed in the app
- Retry opens the new attempt's id from the response.
- With Core unreachable, the matches and search-profile screens showed an empty page; they now say the profiles failed to load.

## Answered (Joey)
- Skip calls `POST /matches/:id/not-interested`, which skips the job in every profile.
- After a retry the old attempt leaves Needs you; Core sets its `dismissedAt`, as the mock does.
