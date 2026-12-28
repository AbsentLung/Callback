# App vs real Core

Every call the app makes, checked against Core on main by reading its routes and by calling them against a freshly seeded database. First pass `df172a1`; reruns on `f54bf72` (after #47, #64, #65) and `2f4c4bd` (2026-12-27, after #66–#70, #77, #78). Run the app against real Core with `npm run dev:real` (MSW off). Core allows only the origin on port 8081 and the app calls port 4000, so both ports must be free.

## Fixed in Core since the first pass
- **CORS** (#64): the preflight answers 204 for `http://localhost:8081`; the browser reaches Core.
- **POST /matches/:id/apply** (#65) returns the list item.
- **Matches routes** (#47): the feed and detail pane load in the browser.
- **Search profiles** (#70): the list with `locations`, the named view and `PUT /search-profiles/:id` all parse. Parse was not called (it needs the LLM).
- **Retry and dismiss** (#68): retry returns the list item with a new id and sets the old attempt's `dismissedAt`; dismiss answers 204.
- **Watched companies** (#66): list, watch, add and remove a board, and unwatch all parse; checked in the browser too.

## Contract ahead of Core
- **POST /applications/:id/approve** returns 202 with no body; the contract (#88) says the list item, so the app shows "Unexpected reply" after a successful approve.
- **GET /applications/:id** drafts don't include `required` yet (Core stores it and checks it on approve).
- **GET /me** has no `homeLocation` or `resumeUploadedAt` yet (#80).

## The app calls it, but main has no route (404)
- **GET /applications/:id/events**: SSE progress (and the internal `/progress` route that feeds it).
- **PUT /applications/:id/cover-letter**: multipart, field `file`.
- **GET /applications/:id/resume**: the detail pane's download link.
- PATCH /applications/:id/drafts/:draftId exists (#68) but wasn't exercised: my local attempt had no drafts.

## Contract ahead of Core
- `GET /applications/:id` drafts don't include `required` yet (Core stores it and checks it on approve).
- `POST /applications/:id/approve` returns 202 with no body; the contract now says the list item.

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
