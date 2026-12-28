# TLDR Decisions (Callback, formerly "Job Finder")
> Note (2026-12-22): apply modes were relabeled. A = review each question (was C), B = fill + Next (unchanged), C = autopilot (was A). Older entries below use the old letters.
> Note (2026-12-22): screenshots were dropped. Applications store answers, a job snapshot and the resume file used; no screenshots.

The running record of design decisions for Job Finder. Each question has my **top recommendation** and the **alternatives**. Answer by number (for example "7: B", "12: agree", or "18: something else, because...") and I'll fill in the **Decision** line.

Status key: ⏳ open · ✅ decided · 🔁 revisit later

Already decided:
- ✅ Q1: Single user v1, built multi-user-ready.
- ✅ Q2/Q3: v1 includes all three apply modes (C, B, A), built together on one engine.
- ✅ Q4: Daily cap set by user tier (owner = unlimited); per-company cap adjustable per user (count and window), default 3 per 90 days.
- ✅ Q5: Runs locally on Joey's machine for v1; designed so a later cloud/hybrid split is easy.
- ✅ Q6: Main backend (with an answer-engine module) + separate apply service, linked by a job queue.
- ✅ Q7: Fastify.
- ✅ Q8: REST + shared Zod schemas, SSE for live progress.
- ✅ Q9: pg-boss behind a queue interface; BullMQ/Kafka later if needed.
- ✅ Q10: npm workspaces (Turborepo later if slow).
- ✅ Q11: Postgres.
- ✅ Q12: Drizzle ORM.
- ✅ Q13: Keep full job history with raw payloads.
- ✅ Q14: Local disk behind a storage interface; R2 later.
- ✅ Q15: Free ATS APIs + Remotive API + Hacker News; sources selectable per user. HiringCafe (Joey's default), LinkedIn and Indeed skipped until there's an API or permission (2026-12-28).
- ✅ Q16: Manual company watch list only, no auto-discovery.
- ✅ Q17: Include HN Who is Hiring as a toggleable source.
- ✅ Q18: Fetch every 6h per source (configurable) + refresh-now.
- ✅ Q19: Company size from source, else LLM-filled, user-editable.
- ✅ Q20: Dedupe by company+title+location; career-page copy is primary.
- ✅ Q21: Rules score on all jobs + LLM fit check on top ~50 new/day.
- ✅ Q22: Light learning: feedback adjusts ranking weights, no ML.
- ✅ Q23: Hard dealbreaker list removes jobs outright.
- ✅ Q24: No-salary jobs sink to bottom labeled; hourly converted to annual (x2080).
- ✅ Q25: Profile from resume upload, manual entry, or LinkedIn export.
- ✅ Q26: Local text extraction + LLM mapping, Zod-validated.
- ✅ Q27: No resume tailoring in v1 (later feature).
- ✅ Q28: Fact-based answer bank for standard questions, never generated.
- ✅ Q29: Cover letter only when required; reviewed unless turned off.
- ✅ Q30: Writing samples + story bank; reuse previously submitted answers.
- ✅ Q33: Reuse approved answers for similar questions (with Q30).
- ✅ Q31: Style guide + automatic anti-slop checker that regenerates; short by default.
- ✅ Q34: Ollama ~4B model on MacBook Neo (8GB); revisit on AWS.
- ✅ Q35: ATS structured question data first, browser DOM fallback.
- ✅ Q36: Playwright + persistent Chromium profile submits for all modes.
- ✅ Q37: Mode B via visible Playwright browser; extension later.
- ✅ Q38: Login-required jobs: show link + note to use extension; drafted answers until it exists.
- ✅ Q39: Never bypass CAPTCHAs: pause in B/C; autopilot queues them in the finish-by-hand list.
- ✅ Q40: Autopilot setting: only previously answered questions, or also confident answers.
- ✅ Q41: Application record in Postgres with job snapshot + answers; screenshots on disk.
- ✅ Q45: No login in v1 (localhost only); accounts in v3.
- ✅ Q46: Sensitive data encrypted at rest, never logged, LLM only when needed. (v1: FileVault only; field-level encryption in v3.)
- ✅ Q47: Unit tests + recorded source fixtures + local fake ATS site.
- ✅ Q48: Dry run on by default (stops before Submit).
- ✅ Q49: Protected main, branch + small PR per item, CI required.
- ✅ Q50: Structured logs + in-app Activity screen, no paid monitoring.
- ✅ Q32: Learns from your edits; the system should keep improving its decisions.
- ✅ Stack: React Native + TypeScript via Expo, web first, then Android/iOS.
- ✅ AI provider: Ollama by default (free, local). Claude API as an optional paid switch.
- ✅ Process: questions → diagrams (Excalidraw) → UI → final run-through → CLAUDE.md → branches and coding.

---

## A. Product scope

**1. Who is v1 for?** ✅
- **Recommend:** Just you (single user), but with a `user_id` on every table so going multi-user later is a migration, not a rewrite.
- Alternatives: (B) Multi-user from day one with sign-up and billing. (C) Strictly single-user with no user concept at all.
- Decision: **A.** Single user (Joey) for v1, but code it to expand to multiple users: `user_id` on every table, no hardcoded single-user assumptions. (2026-12-15)

**2. What counts as "done" for v1?** ✅
- **Recommend:** You can search jobs with your filters, get a ranked list, open one, see every application question with a drafted answer in your voice, edit/approve, and submit on Greenhouse, Lever and Ashby (mode C). Tracking of what you applied to.
- Alternatives: (B) v1 = search + tracking only, AI later. (C) v1 must include autopilot (mode A).
- Decision: **All apply modes in v1.** v1 = search, ranked list, drafted answers in Joey's voice, review/approve (C), screen-by-screen (B) and autopilot (A), plus tracking. Joey will test C and B before turning autopilot on for himself. (2026-12-15)

**3. Order of the three apply modes?** ✅
- **Recommend:** C (review and approve) → B (screen by screen in a real browser) → A (autopilot). Each builds on the previous one's form-filling engine, and C gives you a feedback loop to tune the voice before anything goes out unseen.
- Alternatives: (B) Build A first because volume is the goal. (C) Build B and C together.
- Decision: **Build C, B and A together** on one shared form-filling engine; the modes differ only in how often they pause for you. Joey won't use autopilot until after testing the other modes. (2026-12-15)

**4. Daily application cap for autopilot?** ✅
- **Recommend:** A configurable cap (default 25/day) and a per-company cap (1 role per company per 30 days unless you override). Mass-applying to five roles at one company tends to get you flagged by recruiters.
- Alternatives: (B) No cap. (C) Hard cap with no override.
- Decision: **Caps come from the user's tier/plan.** Owner tier (Joey) = unlimited daily applications. Per-company cap is a free setting **every user can adjust for themselves** (both the count and the window), **default 3 applications per company every 90 days**. Confirmed by Joey 2026-12-16. Implies a `plans`/tiers concept in the data model from day one. (2026-12-15)

## B. Architecture and hosting

**5. Where does the backend run?** ✅
- **Recommend:** On your own machine for v1 (Node service + Postgres in Docker + Ollama). It's free, Ollama needs local hardware anyway, and a browser automation worker is far less likely to be blocked from a home IP than a cloud one.
- Alternatives: (B) Cloud VM (Fly.io, Railway, a $5-10 VPS) with Ollama on the VM, which needs a GPU box for decent speed. (C) Hybrid: API in the cloud, worker + Ollama at home connected through a queue.
- Decision: **A. Run on Joey's machine for v1** (Node service + Postgres in Docker + Ollama + browser worker). Keep the path to hybrid (API in cloud, worker + Ollama at home) open: no assumptions that API and worker share a filesystem or process. (2026-12-15)

**6. Service shape?** ✅
- **Recommend:** A modular monolith: one TypeScript backend with clear modules (jobs, profile, ai, apply, tracking) plus a separate **worker process** for slow jobs (fetching, browser automation, LLM calls). Same codebase, two entry points.
- Alternatives: (B) Separate microservices per module. (C) One process doing everything, including browser automation inside API requests.
- Decision: **Main backend + separate apply service.** (2026-12-15)
  - **Main backend** (modular monolith): jobs, profile, tracking, and a clearly separated **answer engine** module exposed over the API. The answer engine can be split into its own service later without changing callers.
  - **Apply service** (own process/container): reads application questions (all modes) and drives the browser (modes B and A). It calls the answer engine for drafts. Mode C sends drafts to the UI for approval; B and A fill the page directly.
  - The two talk through a job queue, so the apply service can crash, restart or scale without affecting the API.
  - Ollama runs as its own process.

**7. Backend framework?** ✅
- **Recommend:** Fastify (what step 1 already uses): fast, typed, good plugin story.
- Alternatives: (B) NestJS for more structure and DI. (C) Hono (lighter, edge-friendly). (D) Express.
- Decision: **Fastify.** (2026-12-15)

**8. How do app and server talk?** ✅
- **Recommend:** REST with a shared Zod schema package, so the client gets typed request/response types for free. Server-sent events for live progress (application being filled, fetch running).
- Alternatives: (B) tRPC end to end. (C) GraphQL. (D) WebSockets for everything.
- Decision: **REST** with shared Zod schemas for typed requests/responses, plus server-sent events for live progress. (2026-12-15)

**9. Background job queue?** ✅
- **Recommend:** pg-boss (a queue that lives in Postgres), so there's no Redis to run. Plenty for one user's volume.
- Alternatives: (B) BullMQ + Redis (more features, one more service). (C) Simple cron + in-process timers.
- Decision: **pg-boss** to start, wrapped in a small queue interface so moving to BullMQ (or Kafka if usage grows a lot) later is a contained swap. (2026-12-15)

**10. Monorepo tooling?** ✅
- **Recommend:** Keep npm workspaces (already set up) and add Turborepo only if builds get slow.
- Alternatives: (B) pnpm workspaces. (C) Nx.
- Decision: **npm workspaces**; add Turborepo only if builds get slow. (2026-12-15)

## C. Data and storage

**11. Database?** ✅
- **Recommend:** Postgres. Full-text search for job descriptions, JSONB for raw postings and form schemas, `pgvector` later for semantic matching, and it also hosts the queue (Q9).
- Alternatives: (B) SQLite for zero setup, migrate later. (C) Supabase (hosted Postgres + auth + storage).
- Decision: **Postgres** (also hosts the pg-boss queue; pgvector available later). (2026-12-15)

**12. ORM / query layer?** ✅
- **Recommend:** Drizzle: TypeScript-first, SQL-shaped, light migrations.
- Alternatives: (B) Prisma (more batteries, heavier, separate schema language). (C) Kysely (query builder only). (D) Raw SQL.
- Decision: **Drizzle** ORM with Drizzle migrations. (2026-12-15)

**13. Keep job history or just the current snapshot?** ✅
- **Recommend:** Keep every job we've seen with `first_seen_at` / `last_seen_at` / `closed_at`, and store the raw API payload. That lets you see "new since yesterday", spot reposts, and never lose a job you applied to when it gets taken down.
- Alternatives: (B) Only store jobs you saved or applied to. (C) No persistence, fetch live each time (what step 1 does).
- Decision: **Keep full job history:** every job seen, with first_seen_at / last_seen_at / closed_at and the raw API payload. (2026-12-15)

**14. Where do files (resumes, cover letters, screenshots) live?** ✅
- **Recommend:** Local disk folder for v1 behind a small storage interface, so swapping to S3/R2 later is one class.
- Alternatives: (B) S3-compatible bucket from day one. (C) In Postgres as bytea.
- Decision: **Local disk** behind a storage interface for v1; Cloudflare R2 (S3-compatible) is the planned later target. Joey prefers low-cost options. (2026-12-15)

## D. Job ingestion

**15. Which sources in v1?** ✅
- **Recommend:** Greenhouse, Lever, Ashby public APIs + Remotive (built in step 1). Add Workable, SmartRecruiters and Recruitee next, since they also have public job APIs.
- Alternatives: (B) Add a paid aggregator API (e.g. TheirStack, Coresignal, or SerpAPI's Google Jobs) for much wider coverage at a monthly cost. (C) Also scrape LinkedIn/Indeed (not recommended: against their terms, account bans).
- Decision: **C. Free APIs (Greenhouse, Lever, Ashby, Remotive, then Workable/SmartRecruiters/Recruitee) plus LinkedIn/Indeed scraping.** Guardrails: scrape public logged-out listing pages only (never Joey's own account), gentle rate limits, each scraper is a pluggable source that can be switched off on its own. Risk accepted: this is against those sites' terms and they actively block scrapers, so expect breakage and IP blocks. (2026-12-15)
  - Addendum: **HiringCafe** added as a scraped source (it aggregates company career pages, not LinkedIn/Indeed, so it complements rather than replaces them). **Sources are user-selectable** per user: choose which sources to fetch from. Joey's default source is HiringCafe.
  - Update (2026-12-28): **HiringCafe, LinkedIn and Indeed skipped for now.** On 2026-12-27 HiringCafe's and Indeed's public pages returned 403 with a bot check, and LinkedIn's robots.txt and notice forbid automated access. We stop rather than work around a block, so each is a switched-off slot in packages/server/src/fetch/sources/ (hiringCafe.ts, linkedIn.ts, indeed.ts) with the steps to turn it on once there's an API or permission. Remotive's public API (at most 4 calls a day, credited) and Hacker News are built instead; Joey is choosing what replaces the skipped three.

**16. How do we discover which companies to watch?** ✅
- **Recommend:** Start from a curated list you edit, plus a "discover" job that finds new company boards from the job links that show up in aggregators (Remotive, Hacker News "Who's Hiring") and suggests them to you for one-click adding.
- Alternatives: (B) Only the manual list. (C) Buy a company dataset with ATS slugs.
- Decision: **B. Manual watch list only.** Companies to watch are picked by hand; no auto-discovery. (2026-12-15)

**17. Should we pull Hacker News "Who is Hiring" threads?** ✅
- **Recommend:** Yes. It's free via the official HN API, very senior-engineer-heavy, and the LLM can parse the free-text posts into structured jobs.
- Alternatives: (B) Skip it. (C) Add later.
- Decision: **A. Yes, include Hacker News "Who is Hiring"** via the official HN API, LLM-parsed into structured jobs, as a toggleable source. (2026-12-15)

**18. Fetch schedule?** ✅
- **Recommend:** Every 6 hours per source in the worker, plus a manual "refresh now" button. Polite to the APIs, fresh enough for job hunting.
- Alternatives: (B) Hourly. (C) Only on demand when you open the app.
- Decision: **Every 6 hours per source** plus a refresh-now button. Interval is configurable and expected to change once real resource usage is visible. (2026-12-15)

**19. How do we get company size?** ✅
- **Recommend:** Store it on the company record, filled by hand or by the LLM from public info the first time a company appears, and editable by you. Free.
- Alternatives: (B) A paid enrichment API (Clearbit-style). (C) Drop the company-size filter.
- Decision: **A.** Company size stored on the company record: use the source's value when it provides one (e.g. HiringCafe/LinkedIn), otherwise LLM-filled from public info on first sight, always user-editable. Free. (2026-12-15)

**20. Duplicate jobs across sources?** ✅
- **Recommend:** Normalize company + title + location into a fingerprint and keep the ATS copy as the main record, with aggregator copies linked to it.
- Alternatives: (B) Show duplicates. (C) Fuzzy matching with embeddings (later upgrade).
- Decision: **A.** Fingerprint on normalized company + title + location; the company career-page (ATS) copy is the main record, copies from other sources are linked to it. (2026-12-15)

## E. Matching and ranking

**21. How are jobs ranked for you?** ✅
- **Recommend:** Two stages. A cheap rules score (skills overlap, level, YOE, remote, recency, salary) on everything, then an LLM "fit check" only on the top ~50 new jobs per day, which writes a one-line why-or-why-not.
- Alternatives: (B) Rules only (what step 1 does). (C) Embeddings similarity between your resume and each job. (D) LLM on every job (slow on Ollama).
- Decision: **A. Two-stage ranking:** rules score (skills, level, YOE, remote, recency, salary) on every job, then an LLM fit check with a one-line reason on the top ~50 new jobs per day. (2026-12-15)

**22. Should the app learn from your choices?** ✅
- **Recommend:** Yes, lightly: thumbs up/down and "applied/skipped" adjust skill and company weights. No ML training, just weights.
- Alternatives: (B) No learning. (C) Train a proper model later.
- Decision: **A. Light learning:** thumbs up/down and applied/skipped adjust skill and company weights in the ranking. No ML training. (2026-12-15)

**23. Hard dealbreakers?** ✅
- **Recommend:** A dealbreaker list that removes jobs outright (e.g. on-site only, needs clearance, below a salary floor, specific companies or industries).
- Alternatives: (B) Everything is a soft score. 
- Decision: **A. Dealbreaker list** that removes jobs outright (e.g. on-site only, clearance required, below salary floor, blocked companies/industries), user-editable. (2026-12-15)

**24. Salary filter when salary is missing?** ✅
- **Recommend:** Use posted ranges when present (and pay-transparency states make them common), otherwise mark "not listed" and let it through. Don't guess salaries.
- Alternatives: (B) Estimate with the LLM. (C) Hide jobs without salary.
- Decision: **A, modified.** Use posted ranges when present. Jobs without a salary still pass the filter but **sink to the bottom of the feed**, labeled "salary not listed". Hourly-only postings are **converted to annual** (hourly × 40 h × 52 wk = ×2080; similar conversions for daily/weekly/monthly). No guessing salaries. (2026-12-15)

## F. Profile and resume

**25. Resume input format?** ✅
- **Recommend:** Upload PDF or DOCX, we parse it into a structured profile (contact, work history, education, skills, links) that you review once. The structured profile becomes the source of truth.
- Alternatives: (B) Fill the profile by hand. (C) Import from LinkedIn data export.
- Decision: **All three allowed:** upload PDF/DOCX and parse, manual entry, and LinkedIn data-export import. All feed one structured profile that is the source of truth. (2026-12-15)

**26. Resume parsing method?** ✅
- **Recommend:** Extract text locally (pdf text extraction, mammoth for DOCX), then have the LLM map it to the profile schema, validated with Zod.
- Alternatives: (B) A paid parsing API (Affinda etc.). (C) Regex/heuristic parser only.
- Decision: **A.** Extract text locally (PDF text extraction, mammoth for DOCX), then the LLM maps it to the profile schema, validated with Zod. Free. (2026-12-15)

**27. Tailor the resume per job?** ✅
- **Recommend:** Not in v1. Upload the same resume everywhere; revisit once applying works. Tailoring adds a lot (PDF generation, review step) and is where AI-sounding text creeps in.
- Alternatives: (B) Light tailoring: reorder bullets and summary per job, regenerate PDF. (C) Several resume variants you pick from per job type (cheap middle ground).
- Decision: **A. No resume tailoring in v1**; same resume everywhere. Tailoring is a wanted later feature (post-v1 backlog). (2026-12-15)

**28. Standard answer bank?** ✅
- **Recommend:** Yes. A "facts" store for the questions every form asks: work authorization, sponsorship, salary expectation, notice period, relocation, location, EEO answers (including "prefer not to say"), links. These are filled from facts, never generated.
- Alternatives: (B) Let the LLM answer everything.
- Decision: **A. Standard answer bank** of facts (work authorization, sponsorship, salary expectation, notice period, relocation, location, EEO incl. "prefer not to say", links). These questions are filled from facts, never generated. (2026-12-15)

**29. Cover letters?** ✅
- **Recommend:** Only when a form requires one, generated in your voice, always shown for review even in autopilot unless you've turned that off.
- Alternatives: (B) Always attach one. (C) Never.
- Decision: **A. Cover letters only when a form requires one,** written in Joey's voice and always shown for review (even in autopilot) unless that review is turned off. (2026-12-15)

## G. Human-sounding AI answers

**30. How do we capture your voice?** ✅
- **Recommend:** You give 3-5 writing samples (past cover letters, Slack messages, emails you wrote) plus a short "story bank" of real accomplishments with numbers. Every answer must be built from a real story, never invented experience.
- Alternatives: (B) Writing samples only. (C) A tone setting (casual/formal) only.
- Decision: **A.** 3-5 writing samples plus a story bank of real accomplishments with numbers; every answer is built from a real story, never invented experience. **Plus:** answers the user has submitted/approved are saved and reused for similar questions later (e.g. "give me an example of a time you built a feature end to end"). See Q33. (2026-12-15)

**31. Anti-slop rules?** ✅
- **Recommend:** A style guide in the prompt plus an automatic checker after generation that rejects and regenerates on banned phrases ("I am thrilled", "delve", "passionate about leveraging", "fast-paced environment", em-dash overuse), uniform sentence lengths, and generic openers. Answers short by default, matching the length a human would type into that box.
- Alternatives: (B) Prompt rules only. (C) A second LLM pass that "humanizes" (tends to add its own slop).
- Decision: **A.** Style guide in the prompt plus an automatic checker after generation that rejects and regenerates on banned phrases, uniform sentence lengths and generic openers. Answers short by default, matching what a person would type in that box. (2026-12-15)

**32. Learn from your edits?** ✅
- **Recommend:** Yes. Every time you edit a drafted answer in mode C, save the before/after pair and include recent edits as examples in future prompts. This is the biggest lever for sounding like you.
- Alternatives: (B) No.
- Decision: **Yes, required.** Every edit in review mode is saved as a before/after example that feeds future answers, so the system's decisions improve over time. Joey also wants it to "intelligently change its decisions as we go" generally (see Q22 for job ranking). (2026-12-15)

**33. Reuse answers across applications?** ✅
- **Recommend:** Yes. Store every approved answer with the question text. For a similar new question, start from your approved answer and adapt it, rather than generating fresh. Faster on Ollama and more consistent.
- Alternatives: (B) Always generate fresh.
- Decision: **Yes** (decided with Q30). Store every approved/submitted answer with its question; for a similar new question, start from the approved answer and adapt it rather than generating fresh. (2026-12-15)

**34. Which Ollama model, and what hardware do you have?** ✅
- **Recommend:** Tell me your machine (GPU / RAM / Apple Silicon?). As a rough guide, an 8B model (Llama 3.1 8B, Qwen 8B class) runs on most laptops; a 14-32B model writes noticeably better if you have 32GB+ RAM or a decent GPU. Keep the model name in config so you can swap freely.
- Alternatives: (B) Use Claude for writing answers only (best quality, small cost per application) and Ollama for everything else.
- Decision: **Joey's machine: 2026 MacBook Neo** (A18 Pro, 8GB unified memory, per coordinator). Default to a ~4B quantized model (e.g. Qwen3 4B class); an 8B Q4 model fits but is tight alongside Postgres + browser. Model name stays in config (step 1 code currently defaults to llama3.1:8b; change at build time). Revisit model choice when the app moves to AWS. (2026-12-15)

## H. Applying engine

**35. How do we read an application form?** ✅
- **Recommend:** Use the ATS's own structured data first: Greenhouse's job board API returns the question list for each job, Lever and Ashby forms are predictable. Fall back to a browser that reads the page's form fields for anything else.
- Alternatives: (B) Always use the browser and read the DOM. (C) Screenshot + vision model (slow, flaky on Ollama).
- Decision: **A.** Read questions from the ATS's own structured data first (Greenhouse job board API question list; predictable Lever/Ashby forms); fall back to reading form fields in the browser for everything else. (2026-12-15)

**36. How do we submit?** ✅
- **Recommend:** Playwright driving a real Chromium with a persistent profile on your machine, filling the form the way a person would, then submitting. Works the same for all three modes; only the amount of pausing for you changes.
- Alternatives: (B) Post directly to ATS APIs (Greenhouse/Lever application APIs need the company's API key, so not available to us). (C) A Chrome extension that fills forms in your own browser (great for mode B, see Q37).
- Decision: **A. Playwright** driving a real Chromium with a persistent profile on Joey's machine; one engine for all three modes, differing only in how often it pauses. (2026-12-15)

**37. Mode B: browser extension or automated browser?** ✅
- **Recommend:** Automated browser (Playwright, visible window) for v1 since it's one engine for all modes. A Chrome extension later if you want it inside your everyday browser; the extension can reuse the same form-filling logic.
- Alternatives: (B) Extension first. (C) Both at once.
- Decision: **A.** Mode B uses the visible Playwright browser in v1. A Chrome extension may come later, reusing the same form-filling logic. (2026-12-15)

**38. Workday and other account-required sites?** ✅
- **Recommend:** Out of scope for v1 autopilot. Workday needs an account per company and is the most bot-hostile. In mode C we can still draft the answers for you to paste.
- Alternatives: (B) Support Workday with stored per-company logins. (C) Detect and skip.
- Decision: **Joey's variant.** Login-required jobs (Workday etc.) are not autopiloted. They're shown with their link and a note like "Can't be automated without a login. Install our extension, then open the link." Until the extension exists (Q37: later), show the link plus pre-drafted answers to paste. (2026-12-15)

**39. CAPTCHAs?** ✅
- **Recommend:** Never solve or bypass them. Pause the application and notify you to finish it by hand.
- Alternatives: (B) Skip the job.
- Decision: **Never solve or bypass CAPTCHAs.** Modes B and C: pause and let the user solve it, then continue. Autopilot: move the job to the same "finish by hand" queue as Workday/login-required jobs (Q38), and give the user the links later. (2026-12-15)

**40. When is a question "unsure"?** ✅
- **Recommend:** Every answer gets a confidence label. Facts from your answer bank = high. Generated from a matching story = medium. Anything about legal status, salary not in your facts, or a question type we haven't seen = low, which forces a pause even in autopilot.
- Alternatives: (B) Autopilot answers everything. (C) Autopilot skips any job with a low-confidence question.
- Decision: **User chooses when turning autopilot on:** (A) only use answers to questions already answered before (answer bank + previously approved answers), or (B) also allow confident generated answers. Every answer still gets a confidence label; anything below the chosen bar sends the job to the finish-by-hand queue (Q38/Q39). (2026-12-16)

**41. Proof of submission?** ✅
- **Recommend:** Save a screenshot of the filled form, the confirmation page, and a JSON copy of every answer sent, attached to the application record.
- Alternatives: (B) Just mark it applied.
- Decision: **A, plus a full application record in Postgres.** Each submitted application gets a DB row with a snapshot of the job as it was when applied: LLM summary of the description, compensation/pay (annualized per Q24), job link, source it was found on, location, workplace type (on-site/remote/hybrid), company, title, mode used, timestamps, and a JSON copy of every answer sent. Screenshots of the filled form and confirmation page are files on disk (Q14) referenced from that row. Snapshot is kept even if the posting is later taken down. (2026-12-16)

## I. Tracking and follow-up

**42. Application tracker statuses?** ✅ v1: found vs applied only; full statuses in v2 (see L7).
- **Recommend:** Saved → Drafting → Ready for review → Applied → Heard back → Interviewing → Offer / Rejected / Ghosted (auto after 30 days of silence).
- Alternatives: (B) Simpler: Applied / Interviewing / Closed.
- Decision:

**43. Read your email to update statuses?** ✅ Later (v2); see L4/L10.
- **Recommend:** Later (after v1). Gmail is already connected here, so it's possible: classify replies as rejection / interview request / assessment and update the tracker. Read-only.
- Alternatives: (B) In v1. (C) Never, update by hand.
- Decision:

**44. Notifications?** ✅ v1: no notifications sent; the app opens to a "Today" view with the new picks and anything waiting on you (2026-12-18). Follow-up digest comes with v5 (L6).
- **Recommend:** A daily digest of new top matches and anything waiting on you (paused applications, low-confidence questions). Email or push, your pick.
- Alternatives: (B) Real-time push per new match. (C) None, just open the app.
- Decision:

## J. Security and privacy

**45. Auth for v1?** ✅
- **Recommend:** If it runs only on your machine: no login, bound to localhost. If anything is exposed to the internet: a single-user login (passkey or password) from day one.
- Alternatives: (B) Full auth provider (Clerk, Supabase Auth) now.
- Decision: **A. No login in v1**; the app binds to localhost only. Real accounts come in v3 (open to others); user_id on every table keeps that easy. (2026-12-18)

**46. Personal data handling?** ✅
- **Recommend:** Keep resume, EEO answers and any stored site logins encrypted at rest with a local key, never sent to any LLM unless needed for that answer, and never logged. Ollama keeps it all on your machine, which is a nice side benefit.
- Alternatives: (B) Plain storage for v1.
- Decision: **A.** Resume, EEO answers and any stored site logins encrypted at rest with a key kept on the Mac; never logged; sent to the LLM only when a specific answer needs them. (2026-12-19)
- 🔁 **Changed 2026-12-23:** for v1, `user_questions` stays as plain typed columns and relies on FileVault for encryption at rest. Field-level encryption comes in v3, when other users arrive. Never logged and LLM-only-when-needed still apply.

## K. Engineering process

**47. Testing approach?** ✅
- **Recommend:** Unit tests for parsing/ranking/prompt rules, recorded fixtures of real API responses for each source, and a local fake ATS form site for the apply engine so automation is tested without ever submitting a real application.
- Alternatives: (B) Lighter: unit tests only. (C) Heavier: also full E2E on the app with Playwright.
- Decision: **A.** Unit tests (parsing, ranking, anti-slop rules), recorded real API fixtures per source, and a local fake ATS form site so the apply engine is tested end to end without real submissions. (2026-12-19)

**48. A "dry run" mode?** ✅
- **Recommend:** Yes, on by default until you turn it off: the engine fills everything and stops right before Submit.
- Alternatives: (B) No.
- Decision: **A. Dry run on by default** until Joey turns it off: the engine fills everything and stops right before Submit. (2026-12-19)

**49. Branching and PRs?** ✅
- **Recommend:** `main` protected, one feature branch per roadmap item, small PRs that you review, CI running typecheck + tests on every PR.
- Alternatives: (B) Commit straight to main while it's just you.
- Decision: **A.** Protected main, one branch + small PR per roadmap item, reviewed by Joey, CI (typecheck + tests) required before merge. (2026-12-19)

**50. Observability?** ✅
- **Recommend:** Structured logs (pino, built into Fastify) and an "activity log" screen in the app showing what the worker did and why. No external monitoring service in v1.
- Alternatives: (B) Add Sentry/Grafana now.
- Decision: **A.** Structured logs (pino via Fastify) and an in-app Activity screen showing what the worker did and why. No paid monitoring service. (2026-12-19)

---

## L. Changes from Joey's current job-hunt workflow (2026-12-16) ✅

Compared against the Claude job-hunt thread and its "Job Hunt Tracker" sheet (Companies, Jobs, Interviews, Answers). Pending Joey's OK.

**Already covered:** max 3 applications per company per rolling 90 days (Q4); saved answers reused, new ones drafted in a human voice and shown before use (Q28, Q30, Q31, Q33); salary/location/work setup on jobs (Q24, Q41); job history (Q13).

**L1. Add an Interviews entity.** Date/time, type (e.g. phone screen, onsite, "via recruiter"), interviewer name + LinkedIn, status (Pending / Passed / Rejected / Canceled / Unknown), notes, linked to a job. Missing from the plan today. ✅ **Decided 2026-12-16:** yes. Interviews are collected by the Gmail sync (interview invites, calendar invites, scheduling links like Calendly/GoodTime) and can be added/edited by hand. The sync runs **once daily at 5:00 AM Eastern** as part of the daily run (no frequent polling; nobody expects a same-day reply). Google Calendar as a source is a possible later addition. 🔁 **Changed 2026-12-18: interviews move out of v1** (to v2, with email).

**L2. Expand the Company record.** Add a summary (product, funding, growth, interesting facts), plus computed fields: total applications, applications in window, last applied, and "can apply again on" date. Changes Q19: company research (size + summary) only runs once you have an interview with that company, not when a company first appears. Saves LLM time. ✅ **Decided 2026-12-16:** yes, with fewer visible fields: show **Total applications** and **Can apply again on** (blank while under the cap, a date once the cap is hit). No visible "applications in window" or "last applied" counts; the 90-day window is still enforced internally. Research (size + summary) only after an interview.

**L3. Found and applied jobs in one list.** Keep `jobs` and `applications` as separate DB tables (Q41 snapshot stays), but the UI shows one Jobs list with a status, same as the sheet. Each job gets a short role summary. ✅ **Decided 2026-12-16:** yes.

**L4. Gmail sync.** 🔁 **Decided 2026-12-18: not in v1** (email integration is hard; moves to v2). Q43 stays "later". Originally proposed for v1. Daily, read-only: detect new applications (including ones made outside the app, like LinkedIn Easy Apply or a recruiter), rejections and interview invites, and update the tracker. Known patterns: LinkedIn "application was sent" = new application; "Your application to X at Y" = status update.

**L5. Daily run.** ✅ (v1 without Gmail, 2026-12-18) One scheduled daily job at 5 AM ET: find ~10 new best-matching jobs. Gmail sync and the follow-up list join it in v2. Original proposal: Gmail sync → find ~10 new best-matching jobs (top of Q21's ranking) → build the follow-up list. Fetching still runs every 6h (Q18); the daily run picks from what's been fetched.

**L6. Daily follow-up list.** 🔁 **Moved to v2 (2026-12-18)**, since it depends on email and interviews. Answers Q44: the digest leads with emails waiting on your reply, interviews in the next 2 days, and interviews with no news for 7+ days (to nudge). Then the new job picks.

**L7. Status sets.** ✅ **Decided 2026-12-18:** v1 has no application statuses beyond found vs applied (no pending/rejected/interviewing). Full status sets come in v2 with email. Original proposal: Feeds Q42: application statuses include Found, Applied, Interviewing, Rejected, Offer, Ghosted; interview statuses as in L1.

**L8. Import the existing tracker.** ✅ **Decided 2026-12-18: A, import everything, in v5** (CSV upload and/or Google Sheets picker with per-file access). Not planned further until v5. One-time import of the Google Sheet (jobs, companies, interviews, answers) so the per-company cap and answer bank are correct from day one. Optional: keep a Google Sheets export/sync.

**L9. Short column and field names** ✅ (Joey's stated preference) in the UI ("Summary", not "Role summary").

**L10. How the app connects to email.** 🔁 **Deferred to v2 (2026-12-18).**
- **Recommend:** Gmail API with read-only OAuth (`gmail.readonly`), behind a `MailProvider` interface. For Joey alone the Google Cloud app stays in "testing" mode: free, no Google review. Before opening to the public, add an alternative that avoids Google's restricted-scope security assessment: a personal forwarding address (each user sets a mail filter that forwards job emails to the app), or IMAP with an app password for non-Gmail users.
- Alternatives: (B) IMAP + app password for everyone (works with any provider, clunkier setup). (C) Forwarding address only (no inbox access at all, best for privacy; relies on the user's filter catching everything). (D) Gmail API for everyone, accepting the yearly security assessment.
- Decision:

**Excluded on purpose:** the Jan 1 to Apr 1 extra cap rule is personal to Joey's own hunt and is not part of the app.

**v1 tally rule (2026-12-18):** application counts (per-company cap, Total applications, Can apply again on) only count applications made through the app itself. No email-based tracking in v1.

---

## M. Release rounds ✅ (decided 2026-12-18)

**v1: find and apply (Joey only, local Mac)**
- Job fetching from all chosen sources (ATS APIs, HiringCafe default, LinkedIn/Indeed, HN, Remotive), user-selectable, every 6h + refresh
- Filters, dealbreakers, two-stage ranking with LLM fit check, light learning from feedback
- Daily 5 AM run: ~10 new best-match picks
- Profile (resume upload, manual, LinkedIn export), fact-based answer bank, story bank, writing samples
- Answer engine on Ollama: human voice, anti-slop checker, reuse of approved answers, learning from edits
- Apply engine (Playwright): modes C, B and A, dry-run default, caps, CAPTCHA/login jobs go to a finish-by-hand list
- One Jobs list (found vs applied), companies with Total applications + Can apply again on, application records with snapshots and screenshots

**v2: Chrome extension**
- Fill applications inside Joey's own browser, including login-required sites like Workday (reuses the v1 form-filling logic)

**v3: open to other users**
- Auth, plans/tiers and billing, per-user settings

**v4: hosting**
- Cloud hosting (AWS), bigger Ollama model or paid model option, queue upgrade (BullMQ/Kafka) if needed

**v5: track what happens after applying** (not needed for a first demo)
- Email integration (L10; Gmail read-only for Joey, forwarding address / IMAP for other users), application statuses, interviews, daily follow-up list
- Company research once an interview lands
- Resume tailoring per job
- Import existing tracker sheet (everything; CSV or Google Sheets picker). Optional: Google Calendar
