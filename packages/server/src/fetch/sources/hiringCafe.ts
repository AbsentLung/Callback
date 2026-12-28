// HiringCafe (Joey's default in DESIGN.md): OFF, a placeholder only.
// Why: on 2026-12-27 its public /jobs page returned 403 with a Cloudflare bot check ("Just a
// moment"), even though its robots.txt allows /jobs.
// Needs: an official API, or written permission to fetch its listings automatically.
// Until then Callback doesn't fetch from HiringCafe at all (CLAUDE.md: logged-out public pages only,
// and if a site blocks us we stop rather than work around it).
// To turn it on:
//   1. Get the API or written permission, and note its terms and rate limit in notes/fetch.md.
//   2. Uncomment the code below and replace every PLACEHOLDER (URL, query, field names) with the
//      real API's, then record a trimmed response under fixtures/ and add a test like ashby.test.ts.
//   3. Uncomment 'HiringCafe' in SourceName (types.ts) and the hiringCafe lines in sources/index.ts.
//   4. Uncomment HiringCafe's row in db/seed/picklists.ts and run `npm run db:seed` (it only adds missing rows).
//   5. Update the source lists in docs/DESIGN.md and docs/TLDR_Decisions.md (Q15).

// import { z } from 'zod';
// import { parseBoard } from './parseBoard.js';
// import { type BoardPosting, type BoardSource, parseDate } from './types.js';
//
// // PLACEHOLDER field names: match them to the real API's response.
// const postingSchema = z.object({
//   id: z.string(),                // PLACEHOLDER
//   url: z.url(),                  // PLACEHOLDER: prefer the company's own apply link
//   title: z.string().min(1),      // PLACEHOLDER
//   company: z.string().min(1),    // PLACEHOLDER
//   descriptionHtml: z.string(),   // PLACEHOLDER
//   locations: z.array(z.string()),// PLACEHOLDER
//   postedAt: z.string().nullable(),// PLACEHOLDER
// });
//
// const feedSchema = z.object({ jobs: z.array(z.unknown()) }); // PLACEHOLDER envelope
//
// export const hiringCafe: BoardSource = {
//   name: 'HiringCafe',
//   async fetchFeed(http) {
//     const url = 'https://hiring.cafe/PLACEHOLDER/api/jobs'; // PLACEHOLDER
//     const feed = feedSchema.parse(await http.getJson(url));
//     const board = parseBoard(feed.jobs, postingSchema, (job, raw): BoardPosting => ({
//       externalId: job.id,
//       companyName: job.company,
//       url: job.url,
//       title: job.title,
//       descriptionHtml: job.descriptionHtml,
//       locationNames: job.locations,
//       workSetup: 'unknown',
//       employment: 'unknown',
//       pay: null,
//       postedAt: parseDate(job.postedAt),
//       raw,
//     }));
//     // Set complete only if this one call returns the whole current list (see saveBoardJobs).
//     return { ...board, complete: false };
//   },
// };
