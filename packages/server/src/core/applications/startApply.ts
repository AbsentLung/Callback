import type { ApplyMode } from '@callback/shared';
import { and, asc, count, eq, gte, isNull, type SQL, sql } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import {
  applications, companies, jobLocations, jobs, locations, matches, searchProfiles, users,
} from '../../db/schema/index.js';
import type { JobQueue } from '../../queue/jobQueue.js';
import { HttpError, notFound } from '../errors.js';

type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

// Attempts at one company by one user, through match → job and match → search profile.
async function attemptsAtCompany(tx: Tx, userId: number, companyId: number, extra: SQL) {
  const [row] = await tx
    .select({ n: count() })
    .from(applications)
    .innerJoin(matches, eq(matches.id, applications.matchId))
    .innerJoin(jobs, eq(jobs.id, matches.jobId))
    .innerJoin(searchProfiles, eq(searchProfiles.id, matches.searchProfileId))
    .where(and(eq(searchProfiles.userId, userId), eq(jobs.companyId, companyId), extra));
  return row!.n;
}

type Cap = { companyCapMax: number; companyCapDays: number };

// Only submitted attempts count toward the cap; a queued or running one blocks a second start.
async function assertWithinCap(tx: Tx, userId: number, companyId: number, companyName: string, cap: Cap) {
  if (await attemptsAtCompany(tx, userId, companyId, isNull(applications.endedAt))) {
    throw new HttpError(409, `An application to ${companyName} is already in progress`);
  }
  const since = sql`now() - make_interval(days => ${cap.companyCapDays})`;
  const sent = await attemptsAtCompany(tx, userId, companyId, gte(applications.appliedAt, since));
  if (sent >= cap.companyCapMax) {
    throw new HttpError(
      409,
      `You've applied to ${companyName} ${sent} times in the last ${cap.companyCapDays} days (your limit is ${cap.companyCapMax})`,
    );
  }
}

async function loadMatchToApply(tx: Tx, userId: number, matchId: number) {
  const [row] = await tx
    .select({
      matchId: matches.id, jobId: jobs.id, companyId: companies.id, companyName: companies.name,
      title: jobs.title, url: jobs.url, workSetup: jobs.workSetup, salaryMin: jobs.salaryMin,
      salaryMax: jobs.salaryMax, summary: jobs.summary, closedAt: jobs.closedAt,
    })
    .from(matches)
    .innerJoin(searchProfiles, eq(searchProfiles.id, matches.searchProfileId))
    .innerJoin(jobs, eq(jobs.id, matches.jobId))
    .innerJoin(companies, eq(companies.id, jobs.companyId))
    .where(and(eq(matches.id, matchId), eq(searchProfiles.userId, userId)));
  if (!row) throw notFound('Match');
  return row;
}

// The snapshot keeps one place name, not a joined list; the job keeps the full set.
async function firstLocationName(tx: Tx, jobId: number): Promise<string | null> {
  const [row] = await tx
    .select({ name: locations.name })
    .from(jobLocations)
    .innerJoin(locations, eq(locations.id, jobLocations.locationId))
    .where(eq(jobLocations.jobId, jobId))
    .orderBy(asc(locations.name))
    .limit(1);
  return row?.name ?? null;
}

async function createAttempt(db: Db, userId: number, matchId: number, mode: ApplyMode | undefined) {
  return db.transaction(async (tx) => {
    // Serializes a user's applies, so two quick clicks can't both pass the cap check.
    await tx.execute(sql`SELECT pg_advisory_xact_lock(${userId})`);
    const job = await loadMatchToApply(tx, userId, matchId);
    const [user] = await tx.select().from(users).where(eq(users.id, userId));
    if (!user!.resumeKey) throw new HttpError(409, 'Upload a resume before applying');
    if (job.closedAt) throw new HttpError(409, 'This job has been taken down');
    await assertWithinCap(tx, userId, job.companyId, job.companyName, user!);
    const [row] = await tx
      .insert(applications)
      .values({
        matchId, mode: mode ?? user!.defaultMode, resumeKey: user!.resumeKey,
        resumeName: user!.resumeName, title: job.title, companyName: job.companyName, url: job.url,
        workSetup: job.workSetup, salaryMin: job.salaryMin, salaryMax: job.salaryMax,
        location: await firstLocationName(tx, job.jobId), summary: job.summary,
      })
      .returning({ id: applications.id });
    return row!.id;
  });
}

export async function startApply(
  db: Db, queue: JobQueue, userId: number, matchId: number, mode: ApplyMode | undefined,
): Promise<number> {
  const id = await createAttempt(db, userId, matchId, mode);
  try {
    await queue.send('apply', { applicationId: id });
  } catch (err) {
    // Otherwise the attempt looks running forever and blocks this company.
    await db
      .update(applications)
      .set({ endedAt: new Date(), error: 'Could not queue the application' })
      .where(eq(applications.id, id));
    throw err;
  }
  return id;
}
