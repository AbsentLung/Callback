# App vs real Core

Every call the app makes, checked against Core on main by reading its routes and by calling them against a freshly seeded database. First pass `df172a1`; rerun on `f54bf72` (2026-12-27, after #47, #64, #65). Run the app against real Core with `npm run dev:real` (MSW off). Core allows only the origin on port 8081 and the app calls port 4000, so both ports must be free.

## Fixed in Core since the first pass
- **CORS** (#64): the preflight answers 204 for `http://localhost:8081`; the browser reaches Core.
- **POST /matches/:id/apply** (#65) returns the list item; checked against `applicationListItemSchema`.
- **Matches routes** (#47): live; the matches page parses.

## Built, but the shape differs from the contract
- **GET /search-profiles**: items have no `locations` (#53). This blocks the matches and search-profile screens in the browser; Core's open #70 fixes it.
- **GET and POST /search-profiles/:id**: exclusions are ids (`companyIds`, …), not named lists (#53, `searchProfileViewSchema`).
- **POST /search-profiles/:id/exclusions/parse**: returns ids, not named lists (#53, from reading `exclusionsParse.ts`; not called, it needs the LLM).

## The app calls it, but main has no route (404)
- **PUT /search-profiles/:id**: whole-profile save (#53; Core's #70).
- **GET /applications/:id/events**: SSE progress (and the internal `/progress` route that feeds it).
- **PATCH /applications/:id/drafts/:draftId**: Save for later (#31; Core's #68).
- **POST /applications/:id/approve** (Core's #69, #78).
- **POST /applications/:id/retry**, **POST /applications/:id/dismiss** (Core's #68).
- **PUT /applications/:id/cover-letter**: multipart, field `file`.
- **GET /applications/:id/resume**: the detail pane's download link.

## Matches the app
- GET /me; GET /applications (tabs, `q`, cursor, counts); GET /applications/:id (drafts, capUsed, resumeName); POST /applications/:id/cancel (204); POST /search-profiles/:id/refresh (202, empty body); GET /markets, /company-sizes, /sources, /locations?q=, /companies?q=, /skills?q= (arrays); errors as `{ error }` with `issues` on 400.
- Unknown routes answer with Fastify's `{ message, error: "Not Found", statusCode }`, so the app shows "Not Found".

## Fixed in the app
- Retry opens the new attempt's id from the response.
- With Core unreachable, the matches and search-profile screens showed an empty page; they now say the profiles failed to load.
- A reply that breaks the contract showed a raw Zod dump; it now reads "Unexpected reply from GET /search-profiles (0.locations)".

## Answered (Joey)
- Skip calls `POST /matches/:id/not-interested`, which skips the job in every profile.
- After a retry the old attempt leaves Needs you; Core sets its `dismissedAt`, as the mock does.
