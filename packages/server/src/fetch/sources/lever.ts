import { z } from 'zod';
import { parseBoard } from './parseBoard.js';
import {
  type Employment, type JobSource, type PayInterval, type PostedPay, type WorkSetup, parseDate,
} from './types.js';

const jobSchema = z.object({
  id: z.string().min(1),
  text: z.string().min(1),
  hostedUrl: z.url(),
  description: z.string().default(''),
  lists: z.array(z.object({ text: z.string(), content: z.string() })).default([]),
  additional: z.string().default(''),
  categories: z.object({
    commitment: z.string().optional(),
    location: z.string().optional(),
    allLocations: z.array(z.string()).optional(),
  }),
  workplaceType: z.string().optional(),
  createdAt: z.number().optional(),
  salaryRange: z
    .object({ min: z.number(), max: z.number(), currency: z.string(), interval: z.string() })
    .optional(),
});

const workSetups: Record<string, WorkSetup> = { remote: 'remote', hybrid: 'hybrid', onsite: 'onsite' };

const payIntervals: Record<string, PayInterval> = {
  'per-year-salary': 'year',
  'per-month-salary': 'month',
  'per-week-salary': 'week',
  'per-day-wage': 'day',
  'per-hour-wage': 'hour',
};

function toEmployment(commitment: string | undefined): Employment {
  const c = (commitment ?? '').toLowerCase();
  if (c.includes('intern')) return 'intern';
  if (c.includes('part')) return 'partTime';
  if (c.includes('contract') || c.includes('fixed') || c.includes('temp')) return 'contract';
  if (c.includes('full')) return 'fullTime';
  return 'unknown';
}

function toPay(range: z.infer<typeof jobSchema>['salaryRange']): PostedPay | null {
  const interval = range && payIntervals[range.interval];
  if (!range || !interval) return null;
  return { min: range.min, max: range.max, currency: range.currency, interval };
}

// Lever splits the posting into an intro, titled bullet lists and a closing section.
function joinDescription(job: z.infer<typeof jobSchema>): string {
  const lists = job.lists.map((l) => `<h3>${l.text}</h3><ul>${l.content}</ul>`).join('');
  return job.description + lists + job.additional;
}

export const lever: JobSource = {
  name: 'Lever',
  async fetchBoard(http, boardToken) {
    const url = `https://api.lever.co/v0/postings/${encodeURIComponent(boardToken)}?mode=json`;
    const items = z.array(z.unknown()).parse(await http.getJson(url));
    return parseBoard(items, jobSchema, (job, raw) => ({
      externalId: job.id,
      url: job.hostedUrl,
      title: job.text,
      descriptionHtml: joinDescription(job),
      locationNames: job.categories.allLocations ?? (job.categories.location ? [job.categories.location] : []),
      workSetup: workSetups[job.workplaceType ?? ''] ?? 'unknown',
      employment: toEmployment(job.categories.commitment),
      pay: toPay(job.salaryRange),
      postedAt: parseDate(job.createdAt),
      raw,
    }));
  },
};
