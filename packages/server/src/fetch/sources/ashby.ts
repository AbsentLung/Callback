import { z } from 'zod';
import { parseBoard } from './parseBoard.js';
import {
  type Employment, type JobSource, type PayInterval, type PostedPay, type WorkSetup, parseDate,
} from './types.js';

const componentSchema = z.object({
  compensationType: z.string(),
  interval: z.string(),
  currencyCode: z.string().nullable().optional(),
  minValue: z.number().nullable().optional(),
  maxValue: z.number().nullable().optional(),
});

const jobSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  jobUrl: z.url(),
  descriptionHtml: z.string().default(''),
  location: z.string().default(''),
  secondaryLocations: z.array(z.object({ location: z.string() })).default([]),
  isListed: z.boolean().default(true),
  workplaceType: z.string().nullable().optional(),
  employmentType: z.string().nullable().optional(),
  publishedAt: z.string().nullable().optional(),
  compensation: z
    .object({ summaryComponents: z.array(componentSchema).default([]) })
    .nullable()
    .optional(),
});

const boardSchema = z.object({ jobs: z.array(z.unknown()) });

const workSetups: Record<string, WorkSetup> = { Remote: 'remote', Hybrid: 'hybrid', OnSite: 'onsite' };

const employments: Record<string, Employment> = {
  FullTime: 'fullTime',
  PartTime: 'partTime',
  Intern: 'intern',
  Contract: 'contract',
  Temporary: 'contract',
};

const payIntervals: Record<string, PayInterval> = {
  '1 YEAR': 'year',
  '1 MONTH': 'month',
  '1 WEEK': 'week',
  '1 DAY': 'day',
  '1 HOUR': 'hour',
};

// Only base salary counts; equity, bonus and commission components are ignored.
function toPay(job: z.infer<typeof jobSchema>): PostedPay | null {
  const salary = job.compensation?.summaryComponents.find((c) => c.compensationType === 'Salary');
  const interval = salary && payIntervals[salary.interval];
  if (!salary || !interval || (salary.minValue == null && salary.maxValue == null)) return null;
  return {
    min: salary.minValue ?? null,
    max: salary.maxValue ?? null,
    currency: salary.currencyCode ?? null,
    interval,
  };
}

export const ashby: JobSource = {
  name: 'Ashby',
  async fetchBoard(http, boardToken) {
    const url = `https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(boardToken)}?includeCompensation=true`;
    const board = boardSchema.parse(await http.getJson(url));
    return parseBoard(board.jobs, jobSchema, (job, raw) =>
      job.isListed
        ? {
            externalId: job.id,
            url: job.jobUrl,
            title: job.title,
            descriptionHtml: job.descriptionHtml,
            locationNames: [job.location, ...job.secondaryLocations.map((l) => l.location)].filter(Boolean),
            workSetup: workSetups[job.workplaceType ?? ''] ?? 'unknown',
            employment: employments[job.employmentType ?? ''] ?? 'unknown',
            pay: toPay(job),
            postedAt: parseDate(job.publishedAt),
            raw,
          }
        : null,
    );
  },
};
