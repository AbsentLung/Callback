# Callback

Callback searches the job boards I care about, ranks what it finds against my profile, and applies for me. Answers are written in my own voice from things I've actually done. v1 runs on my laptop for one user, and every table carries a user ID so it can open up to other people later.

## Goals for v1
- Pull jobs from company ATS boards, HiringCafe, LinkedIn, Indeed, Hacker News and Remotive, with each source switchable per user.
- Filter and rank them, and show about 10 new picks every morning.
- Apply in three modes: review every answer (A), fill one screen at a time (B), or autopilot (C).
- Write answers that read like a person typed them, and get better from my edits.
- Keep a record of every application, including what the job looked like and what was sent.

## Release plan
- v1: find and apply. Local, single user.
- v2: Chrome extension, so login-only sites like Workday can be filled inside my own browser.
- v3: open to other users (accounts, plans, per-user settings).
- v4: cloud hosting.
- v5: after-apply tracking: email sync, statuses, interviews, follow-ups, company research, resume tailoring, importing my old tracker sheet.

## Architecture

![System overview](docs/diagrams/1-system-overview.png)

- Web app: Expo (React Native + TypeScript), web first, so the same code ships to iOS and Android later.
- Core Service: the API the client talks to, a Fastify modular monolith with jobs, profile, applications and answers modules. REST with shared Zod schemas, plus server-sent events for live progress. Listens on localhost only in v1.
- Fetch Service: its own process. Pulls every source every 6 hours (plus a refresh button) and runs the 5 AM daily pick.
- Apply Service: its own process. Reads application forms and drives Chromium through Playwright.
- Postgres: all data, and the pg-boss job queue, so there's no Redis to run.
- LLM: Ollama locally and for the initial release (a ~4B model on an 8GB MacBook), Claude at full scale, both behind the same interface.
- Blob storage: resumes on local disk in v1, Cloudflare R2 for the initial release, S3 at full scale, behind one storage interface.
- npm workspaces monorepo: apps/app, packages/server, packages/shared. Drizzle for the schema and migrations.
- Tests: unit tests for parsing, ranking and the anti-slop rules; recorded real responses from each source; a local fake ATS site so the apply engine is tested end to end without sending a real application.
- Structured logs plus an Activity screen that shows what the worker did and why.

## Data model

![Data model](docs/diagrams/2-data-model.png)

- Users and user_ tables hold who you are, and everything that you've filled out in an application.
- A user has one or more Search Profiles, one per kind of job they're hunting (e.g. Senior SWE $180K+ in the NYC area).
- Table prefixes: user_ belongs to a user, sp_ to a search profile, sp_exc_ are search profile's exclusions.
- Jobs keeps every posting we've seen, even after it's taken down.
- Matches is the per-search-profile view of a job
- Applications records every application: the mode, what was sent, and the job as it looked
- Locations are a tree (region → country → state → metro → city → borough → neighborhood) put together in location_ancestors. Seeded from GeoNames plus hand-made regions/metros (`npm run db:seed-geo` downloads and loads it). Place data from [GeoNames](https://www.geonames.org/), licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

## Finding and applying to jobs
- Jobs are fetched every 6 hours (or on demand with Refresh), and the day's top ~10 picks are ready at 5am.
- Cap check first: 3 applications per company per 90 days by default, adjustable by each user.
- Mode A shows each question and draft for approval.
- Mode B fills a screen in a visible browser and clicks Next.
- Mode C submits on its own, using either only previously answered questions or confident answers too. Every answer gets a confidence label. If we aren't certain that the user has already answered the question, we'll ask again unless they approve full autopilot.
- Sources: Greenhouse, Lever and Ashby public APIs; HiringCafe (my default), LinkedIn and Indeed scraped from logged-out public pages at a gentle rate
- Ranking: a cheap rules score on everything (skills, level, experience, remote, recency, salary), dealbreakers removed outright, jobs with no listed salary pushed to the bottom. The LLM checks the top ~50 new jobs and writes one line on why each fits or doesn't.

## Running it
Postgres, Core and Fetch run in Docker. Apply runs on your Mac, because mode B fills forms in a Chromium window you can see, and a container has no screen to show it on. Ollama runs on your Mac too.

1. `npm install`, `npx playwright install chromium` and `cp .env.example .env`.
2. In `.env`, set `SCHEDULE_TZ` (e.g. `America/New_York`), since containers run in UTC, and `CORE_SERVICE_TOKEN` (`openssl rand -hex 32`), since Apply won't start without it.
3. `docker compose up -d`. This starts Postgres, applies migrations and the base seed, then starts Core on 127.0.0.1:4000 and Fetch. Change the host port with `CORE_PORT`, and set `CORE_URL` to match so Apply finds it.
4. Once only: `npm run db:seed-geo` loads place data (downloads into data/geonames, needs `unzip`).
5. `npm run dev:apply` starts Apply, and `npm run web:real -w @callback/app` starts the web app against the real Core (`npm run dev:web` uses mock data).

Don't run `npm run dev` or `npm run dev:real` alongside Compose: both start their own Core on port 4000.

Inside the containers, the database, Ollama (`host.docker.internal:11434`), storage path and Core's port are set by docker-compose.yml, so host values in `.env` don't leak in. Core and Fetch share only `data/blobs` (resumes and cover letters) with the host; Apply's saved sign-ins in `data/browser-profile` stay out of the containers.

## Docs
- [Design](docs/DESIGN.md)
- [API](docs/API.md)
- [Decision log](docs/TLDR_Decisions.md)
- Diagrams and UI wireframes: docs/diagrams/, docs/ui/ (open the .excalidraw files at excalidraw.com)
