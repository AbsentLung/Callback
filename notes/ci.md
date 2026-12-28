# CI notes

GitHub Actions (.github/workflows/ci.yml): decisions and limitations.

## Decisions
- One job runs `npm ci`, lint, typecheck and `npm test` on every PR and on pushes to main (Q49); alternative: separate jobs per check; one job installs once and the suite is small.
- Postgres 17 runs as a service container on host port 5433 and CI copies .env.example to .env, so CI uses the same settings as local dev; alternative: CI-only env vars; those would drift from the documented setup.
- Node 26 in CI (what dev machines run; `engines` allows >=22.12); alternative: a matrix down to 22.12; doubles the run time for a single-user v1.
- Chromium is installed with `npx playwright install --with-deps chromium` on every run, not cached; alternative: cache ~/.cache/ms-playwright; saves about a minute but the cache key has to follow the Playwright version.
- Superseded runs on the same branch are cancelled (concurrency group per ref).

## Stubs and limitations
- Making CI required before merge is a branch protection setting on GitHub; the workflow alone doesn't enforce it.
- npm 11 skips some install scripts (esbuild, @parcel/watcher, fsevents) unless approved; tests pass without them locally and in a clean copy, so CI doesn't approve them.
