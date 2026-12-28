import { z } from 'zod';
import { payOf } from './pay.js';
import { type BoardPosting, type BoardSource, type Employment, parseDate } from './types.js';

// Remotive's documented public API. Its robots.txt disallows /api/*, but the API is published
// for this use; Joey approved it with at most 4 calls a day (2026-12-28).
const feedUrl = 'https://remotive.com/api/remote-jobs';

const jobSchema = z.object({
  id: z.union([z.string(), z.number()]).transform(String),
  url: z.url(),
  title: z.string().min(1),
  company_name: z.string().min(1),
  job_type: z.string(),
  publication_date: z.string().nullable(),
  candidate_required_location: z.string(),
  salary: z.string(),
  description: z.string(),
});
const idOnly = z.object({ id: z.union([z.string(), z.number()]).transform(String) });
const feedSchema = z.object({ jobs: z.array(z.unknown()) });

const employment: Record<string, Employment> = {
  full_time: 'fullTime', part_time: 'partTime', contract: 'contract', freelance: 'contract', internship: 'intern',
};

// "USA, Canada, USA timezones" → ["Remote, USA", "Remote, Canada"]; "Worldwide" names no place.
function places(required: string): string[] {
  return required.split(/\s*,\s*/).map((p) => p.trim())
    .filter((p) => p && !/worldwide|anywhere|time ?zones?|\(|\)/i.test(p))
    .map((p) => `Remote, ${p}`);
}

// Remotive's terms: link back to the job on Remotive and mention Remotive as the source.
const credit = (url: string) => `<p>Found on <a href="${url}">Remotive</a>.</p>`;

function toPosting(job: z.infer<typeof jobSchema>, raw: unknown): BoardPosting {
  return {
    externalId: job.id,
    companyName: job.company_name,
    url: job.url,
    title: job.title,
    descriptionHtml: credit(job.url) + job.description,
    locationNames: places(job.candidate_required_location),
    workSetup: 'remote',
    employment: employment[job.job_type] ?? 'unknown',
    pay: job.salary ? payOf(job.salary) : null,
    postedAt: parseDate(job.publication_date ? `${job.publication_date}Z` : null),
    raw,
  };
}

export const remotive: BoardSource = {
  name: 'Remotive',
  oncePerWindowHours: 6,
  async fetchFeed(http) {
    const feed = feedSchema.parse(await http.getJson(feedUrl));
    const postings: BoardPosting[] = [];
    const invalidIds: string[] = [];
    let invalidCount = 0;
    for (const raw of feed.jobs) {
      const job = jobSchema.safeParse(raw);
      if (job.success) {
        postings.push(toPosting(job.data, raw));
        continue;
      }
      invalidCount++;
      const id = idOnly.safeParse(raw);
      if (id.success) invalidIds.push(id.data.id);
    }
    // The feed is the whole current list, so jobs missing from it have left Remotive.
    return { postings, invalidCount, invalidIds, complete: true };
  },
};
