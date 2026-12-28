// LinkedIn: OFF, a placeholder only.
// Why: its robots.txt disallows everything for general bots, and its notice forbids automated
// access without LinkedIn's express permission (checked 2026-12-27).
// Needs: an official API (LinkedIn's partner job APIs), or written permission from LinkedIn.
// Until then Callback doesn't fetch from LinkedIn at all (CLAUDE.md: logged-out public pages only,
// and if a site blocks us we stop rather than work around it).
// To turn it on:
//   1. Get the API or written permission, and note its terms and rate limit in notes/fetch.md.
//   2. Uncomment the code below and replace every PLACEHOLDER (URL, query, field names) with the
//      real API's, then record a trimmed response under fixtures/ and add a test like ashby.test.ts.
//   3. Uncomment 'LinkedIn' in SourceName (types.ts) and the linkedIn lines in sources/index.ts.
//   4. Uncomment LinkedIn's row in db/seed/picklists.ts and run `npm run db:seed` (it only adds missing rows).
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
// export const linkedIn: BoardSource = {
//   name: 'LinkedIn',
//   async fetchFeed(http) {
//     const url = 'https://api.linkedin.com/PLACEHOLDER/jobs'; // PLACEHOLDER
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
