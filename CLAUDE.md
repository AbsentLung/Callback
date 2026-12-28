# Callback

Job search and auto-apply app. v1 is local and single-user (Joey). Read these before changing anything:

- docs/DESIGN.md: what we're building and why (source of truth: Joey's Google Doc, mirrored here)
- docs/API.md: every Core Service endpoint
- docs/diagrams/2-data-model.png and docs/diagrams/d2.mjs: the schema (d2.mjs lists every table and column)
- docs/ui/*.png: wireframes for the 7 v1 screens
- docs/TLDR_Decisions.md: the decision log (older entries use old mode letters; see the note at the top)

## Stack
- npm workspaces monorepo: `apps/app` (Expo, React Native + TypeScript, web first), `packages/server` (Core Service, Fetch Service and Apply Service entry points), `packages/shared` (Zod schemas and types shared by app and server).
- Core Service: Fastify modular monolith (modules: jobs, profile, searchProfiles, applications, answers). REST + SSE for live apply progress. Listens on localhost only in v1. No sign-in: an auth stub sets the seeded user's id on every request.
- Fetch Service and Apply Service: separate processes, no HTTP. They pull work from pg-boss queues in Postgres. pg-boss's scheduler enqueues fetches every 6 hours and the 5 AM daily pick.
- Apply Service drives Chromium with Playwright. It calls Core's internal routes to draft answers and report progress.
- Postgres + Drizzle (schema and migrations). pg-boss for queues. No Redis.
- LLM behind one interface: Ollama locally (small ~4B model, 8GB Mac), Claude later. Never call a provider SDK outside that interface.
- File storage behind one interface: local disk in v1 (resumes and cover letters only), R2 then S3 later.
- `docker compose up` runs Postgres, Core and Fetch. Apply runs on the host (`npm run dev:apply`), because mode B needs a browser window you can see.

## Data rules (non-negotiable)
- Normalize. No arrays or JSON for relational data, no two values in one column, no comma-separated lists, no key/value text columns that need parsing. Use typed columns (int, bool, enum, date) and child or join tables. Only `jobs.raw` (untouched source payload, never read by app logic) is jsonb.
- Columns are camelCase. Table prefixes: `user_` belongs to a user, `sp_` to a search profile, `sp_exc_` is a search profile's exclusion (dealbreaker).
- Every user-owned table carries `userId` (directly or through its parent) so v3 can add real users.
- Locations are a tree: `locations.parentId` plus the closure table `location_ancestors`. Match with a join, never by comparing place names as strings.
- `applications` holds every attempt; `appliedAt` is null until it is actually submitted. `handoff` (login | newQuestions | unsupported) says why Apply stopped.
- `user_questions` is plain typed columns in v1 (FileVault covers the disk); field-level encryption comes in v3.
- Schema changes update docs/diagrams/d2.mjs in the same PR.

## Apply rules (non-negotiable)
- Modes: A = review every answer in the app, B = fill each screen in a visible browser and click Next, C = autopilot.
- Never solve, bypass or answer CAPTCHAs, human-verification questions, or emailed security codes. Never add code that does.
- Respect the company cap (default 3 applications per company per 90 days, per user setting) before starting an apply.
- Tests never submit a real application. Use the local fake ATS site, and keep the dry-run config flag (stop before the final Submit) on in development.
- Answers must read like a person wrote them: plain, specific, no AI tone. Reuse saved answers (`user_answers`) word for word when the question matches.
- Scrape only logged-out public pages, at a gentle rate.

## Workflow
- No code without a plan: check the docs first; if something isn't covered, ask Joey rather than guess.
- One branch per task, worked in its own git worktree. Keep PRs under ~500 lines of diff; split bigger work.
- Every PR: tests for new logic, `npm run lint`, `npm run typecheck` and `npm test` pass.
- Reviews: a second Claude instance plus CodeRabbit review each PR before merge.
- Commit messages: imperative, short summary line.

## Commands
- `npm install`, then `cp .env.example .env`, then `npx playwright install chromium` (Apply and its tests)
- `docker compose up -d db` (Postgres on host port 5433; override with `DB_PORT`)
- `npm run db:migrate` / `npm run db:seed` (`npm run db:generate` after schema changes); `npm run db:seed-geo` loads GeoNames places (downloads once into data/geonames, needs `unzip`)
- `npm run dev` (Expo web + Core on 127.0.0.1:4000), `npm run dev:fetch`, `npm run dev:apply`
- Or everything but Apply and the web app in Docker: `docker compose up -d` (needs `SCHEDULE_TZ` in .env), then `npm run dev:apply` and `npm run web:real -w @callback/app` on the host. Don't also run `npm run dev` or `dev:real`: both start Core on port 4000.
- `npm run lint`, `npm run typecheck`, `npm test` (tests need the db container; they use a throwaway `callback_test` database)
- Config comes from `.env` (see .env.example): Ollama URL, model and timeout, blob dir, and `SCHEDULE_TZ` for the 6-hourly fetch and 5 AM pick (defaults to the machine's time zone).
- Add app packages with `npx expo install <pkg>` from apps/app, so versions match the Expo SDK.
