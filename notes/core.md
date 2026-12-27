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
- Matches list order: listed salary first (salaryMin or salaryMax set, Q24), then score desc, then id desc; keyset cursor (base64url JSON of that key); the cursor score is cast to `real` so float rounding can't skip or repeat rows; alternative: offset paging; stable under inserts.
- No `state` on GET matches means all states; `counts` always covers the whole profile.
- PATCH /matches/:id can't change the state of an applied match (409) but can still vote; not-interested skips that jobId in all the user's profiles except applied matches; returns 204.

## Stubs and limitations
- `/me` doesn't return `resumeName` yet; it waits for app-ui's screen-7 contract, along with the list/detail fields, retry and dismiss.
- A filename cut at 200 chars can lose its extension; the stored key still has the real one.
- docs/diagrams/2-data-model.png is not re-rendered (same tooling gap as in NOTES.md); d2.mjs is current.
- Exclusions parse is tested with a fake LLM only; prompt quality with qwen3:4b is unverified.
- Answer search doesn't use the GIN trigram index (word_similarity with a custom threshold isn't indexable); fine at one user's scale.
- The matches list doesn't hide duplicate jobs (`duplicateOf`) or closed ones; assumption: Fetch only matches canonical jobs.
