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
- Matches list order: listed salary first (salaryMin or salaryMax set, Q24), then score desc, then id desc; keyset cursor (base64url JSON of that key); the cursor score is cast to `real` so float rounding can't skip or repeat rows; alternative: offset paging; stable under inserts.
- No `state` on GET matches means all states; `counts` always covers the whole profile.
- PATCH /matches/:id can't change the state of an applied match (409) but can still vote; not-interested skips that jobId in all the user's profiles except applied matches; returns 204.

## Stubs and limitations
- `/me` doesn't return `resumeName` yet; it waits for app-ui's screen-7 contract, along with the list/detail fields, retry and dismiss.
- A filename cut at 200 chars can lose its extension; the stored key still has the real one.
- docs/diagrams/2-data-model.png is not re-rendered (same tooling gap as in NOTES.md); d2.mjs is current.
- The matches list doesn't hide duplicate jobs (`duplicateOf`) or closed ones; assumption: Fetch only matches canonical jobs.
