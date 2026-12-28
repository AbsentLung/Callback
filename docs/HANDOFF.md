# Handoff

Where Callback stands and how to carry on. Written 2026-12-27 against main at `2f4c4bd`. Check `git log` and the open pull requests first: some of what is listed as open may have merged.

## Where to look

| Question | Read |
|---|---|
| Rules, stack, commands | [CLAUDE.md](../CLAUDE.md) |
| What we're building and why | [DESIGN.md](DESIGN.md) (mirrors Joey's Google Doc, which wins if they differ) |
| Why a choice was made | [TLDR_Decisions.md](TLDR_Decisions.md), then the root [NOTES.md](../NOTES.md) |
| Endpoints | [API.md](API.md) |
| Tables | [diagrams/d2.mjs](diagrams/d2.mjs), then `packages/server/src/db/schema/` |
| Screens | [ui/](ui/) wireframes |
| A service's decisions and known limits | [notes/](../notes/): `core.md`, `fetch.md`, `apply.md`, `app-ui.md`, `app-ui-vs-core.md`, `ci.md` |

Some lines under "Stubs and limitations" in `notes/` are out of date. Trust the code.

## How Joey works

- Plan first. If the docs don't cover something, ask, with a recommendation and the alternatives.
- Four parallel streams, each in its own git worktree: `core-api`, `fetch`, `apply`, `app-ui`. Branches are named `<stream>/<number>-<topic>`, and dependent PRs are stacked.
- A second AI reviews each PR. **Ask Joey before every merge.** Use merge commits, not squash, because PRs are stacked. Merge in order, and point the next PR at main first.
- Each worktree needs its own test database, or their tests wipe each other: set `TEST_DATABASE_URL` in `.env` to something like `callback_fetch_test`.
- Two PRs that each add a migration will clash on the number. The later one deletes its migration files and runs `npm run db:generate` again after merging main.
- Joey prefers free, local options and short names in the UI.
- The repo is public. Never commit personal details, tokens, or recorded pages with tokens in them.

## What works

- **Core:** profile, search profiles with dealbreakers, matches, watched companies, applying with the company cap, drafting answers (saved answers, then profile facts, then the LLM with an anti-slop check), review, approve, retry and dismiss.
- **Fetch:** Greenhouse, Lever and Ashby boards of watched companies every 6 hours; normalizing, deduping, rules ranking, LLM fit notes, the 5 AM pick. The plumbing for whole job boards is in, but no board uses it yet.
- **Apply:** modes A, B and C, tested end to end against the local fake ATS. Dry run is on by default.
- **App:** matches, apply review, applications and search profiles.
- **CI:** lint, typecheck and tests on every PR.

Nobody has yet run the whole thing on real data: a real posting, the real Ollama model, and all services together. Treat that as untested.

## Open pull requests

- **#79, #80, #82, #84, #86 to #91:** reviewed. All ten merged together pass every check. #82 blocks writes on real ATS pages during a dry run, so it must be in before Apply opens a real posting.
- **#92:** Companies to watch screen. Its text says jobs come only from watched companies, which stops being true once job boards are added.
- **#93 to #96** (stacked): `required` on drafts, saved progress step, live progress, resume download and cover letter upload. #94 and #96 add migrations `0005` and `0006`, but main already has both numbers, so they need new ones. #93 and #88 both add `required`; keep it non-optional.
- **#85:** Joey's own change to CLAUDE.md. Leave it to him.

## What is left for v1

In the order I'd do it.

1. **Merge the open PRs** above.
2. **Fill real application forms (Apply).** The biggest gap. Custom dropdowns, Yes/No button groups and Lever's question cards can't be filled yet, so most real Greenhouse and Ashby forms stop as `unsupported`. Test pages are in `packages/server/src/apply/ats/fixtures/`. Then attach cover letters.
3. **Core: the `/me` additions** in #80 (`homeLocation`, `resumeUploadedAt`). The app reads them from `GET /me`, so against real Core that call fails until they exist.
4. **App: the missing screens.** Profile (#86 has its data layer), answer bank and settings, then first-launch onboarding.
5. **First real run, dry run on.** Run Ollama with `qwen3:4b`, all three services and the app on Joey's Mac. Check draft quality, fit notes, exclusion parsing, resume parsing, and that drafting fits its 270 s limit.
6. **Fetch: reach.**
   - Seed GeoNames. Only a few cities resolve today, which weakens location filters and deduping. Keep the hand-made New York tree.
   - Hacker News "Who is hiring". On every fetch, close jobs posted before the current thread began. Prefer the company's own link.
   - Remotive. At most 4 calls a day, counting manual refreshes, with a credit and a link back. One posting that's always invalid must not stop old jobs from closing.
   - Show a board's copy of a job when the main copy belongs to a company the user doesn't watch. Today neither shows.
7. **Fetch: ranking.** Company market and size (the market dealbreaker does nothing until then), and learning from votes, which are stored but unused.
8. **Smaller pieces.** Activity screen, LinkedIn data-export import, and `docker compose` for the services (only Postgres is in it now).

Follow-ups from review:

- `recordApproval` in `reviewRoutes.ts` locks the application row and then the user lock, while retry takes them the other way round, so the two at once can deadlock. Take the user lock first in both.
- The form reader should clear old `data-callback-form` marks before it marks a new form area, and should prefer the area with the application's fields when a page also has a search or newsletter form.
- The dry-run write guard covers Greenhouse, Lever and Ashby only. Blocking writes on every non-local site would be safer.

## Decisions to get from Joey

- **Human checks.** A page with a CAPTCHA already stops and goes back to Joey. Written "are you human?" questions and emailed security codes aren't recognized yet, so the LLM could draft an answer to one. Joey wants this work done last and wants to be asked before anyone starts it. Raise it before dry run is ever turned off. The Claude sessions wrote no code to get past these checks.
- **HiringCafe, LinkedIn and Indeed.** Switched off: HiringCafe and Indeed answered with a bot check, and LinkedIn forbids automated access. Each has a commented-out slot in `packages/server/src/fetch/sources/`. What replaces them is undecided. Options are more ATS boards (Workable, SmartRecruiters, Recruitee) or suggesting companies found on Hacker News and Remotive.
- **Turning dry run off** (`APPLY_DRY_RUN=false`). Only Joey decides, after the first real run looks right.
