# NOTES

Decision log for the code (product decisions live in docs/TLDR_Decisions.md). One line each: decision; alternative; trade-off.

## Decisions
- TypeScript ~6.0.3 everywhere; TS 7 is out; typescript-eslint and the Expo template don't support 7 yet.
- Workspace packages are consumed as TS source (no build step), run with tsx; alternative: compile each package; simpler now, but Docker images will need tsx too.
- `npm run dev` runs Core and Expo web with `&` plus a trap that kills the whole group on Ctrl-C or when either exits; alternative: add `concurrently`; no new dependency, but the two outputs interleave.
- Docker Postgres maps to host port 5433; alternative: 5432; avoids clashing with a native Postgres (Joey's Mac runs one).
- Diagram tooling under docs/ is not linted; alternative: lint it too; it's throwaway generator code.
- Removed the Expo template's LICENSE and .claude plugin settings, kept its AGENTS.md; alternative: keep them all; the license was Expo's, and the plugin is Joey's call.

## Stubs and limitations
- Fetch and Apply entry points are stubs that log and exit (workers come later).
- docker-compose runs Postgres only; the three services get added once they do real work (CLAUDE.md says compose runs all of them).
- The auth stub (seeded userId on each request) lands with the seed in PR 2, since there is no user id before that.
- No app tests yet; Vitest covers packages/* only.
