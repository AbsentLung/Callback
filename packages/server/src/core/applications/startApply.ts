import type { ApplyMode } from '@callback/shared';
import { and, asc, count, eq, gte, isNotNull, isNull, or, type SQL, sql } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import {
  applicationDrafts, applications, companies, jobLocations, jobs, locations, matches, searchProfiles, users,
} from '../../db/schema/index.js';
import type { JobQueue } from '../../queue/jobQueue.js';
import { type AttemptEvents, endedBecause } from './attemptEvents.js';
import { notWhileUnclear } from './unclear.js';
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
  // An unclear attempt may have gone through, so it counts from when it ended.
  const sent = await attemptsAtCompany(tx, userId, companyId, or(
    gte(applications.appliedAt, since),
    and(eq(applications.handoff, 'unclear'), gte(applications.endedAt, since)),
  )!);
  if (sent >= cap.companyCapMax) {
    throw new HttpError(
      409,
      `You've applied to ${companyName} ${sent} times in the last ${cap.companyCapDays} days (your limit is ${cap.companyCapMax})`,
    );
  }
}

// The same job can be matched by several search profiles; one submission is enough.
async function assertJobNotApplied(tx: Tx, userId: number, jobId: number) {
  const [row] = await tx
    .select({ appliedAt: applications.appliedAt })
    .from(applications)
    .innerJoin(matches, eq(matches.id, applications.matchId))
    .innerJoin(searchProfiles, eq(searchProfiles.id, matches.searchProfileId))
    .where(and(
      eq(searchProfiles.userId, userId), eq(matches.jobId, jobId),
      or(isNotNull(applications.appliedAt), eq(applications.handoff, 'unclear')),
    ))
    .limit(1);
  if (row?.appliedAt) throw new HttpError(409, 'You already applied to this job');
  if (row) throw new HttpError(409, notWhileUnclear);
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
    await assertJobNotApplied(tx, userId, job.jobId);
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

// Sends the apply job; if that fails the attempt is ended, or it would look running and block the company.
export async function queueAttempt(db: Db, queue: JobQueue, events: AttemptEvents, id: number): Promise<void> {
  try {
    await queue.send('apply', { applicationId: id });
  } catch (err) {
    await db
      .update(applications)
      .set({ endedAt: new Date(), error: 'Could not queue the application' })
      .where(eq(applications.id, id));
    await events.ended(id, endedBecause.notQueued);
    throw err;
  }
}

export async function startApply(
  db: Db, queue: JobQueue, events: AttemptEvents, userId: number, matchId: number, mode: ApplyMode | undefined,
): Promise<number> {
  const id = await createAttempt(db, userId, matchId, mode);
  await queueAttempt(db, queue, events, id);
  return id;
}

// A new attempt with the old one's snapshot and drafts; the old row stays as history. Retry keeps the mode.
export async function copyAttempt(tx: Tx, userId: number, oldId: number, mode?: ApplyMode): Promise<number> {
  // Re-entrant: approve already holds it when it calls this.
  await tx.execute(sql`SELECT pg_advisory_xact_lock(${userId})`);
  const [old] = await tx
    .select({ attempt: applications })
    .from(applications)
    .innerJoin(matches, eq(matches.id, applications.matchId))
    .innerJoin(searchProfiles, eq(searchProfiles.id, matches.searchProfileId))
    .where(and(eq(applications.id, oldId), eq(searchProfiles.userId, userId)))
    .for('update', { of: applications });
  if (!old) throw notFound('Application');
  const prev = old.attempt;
  if (prev.appliedAt) throw new HttpError(409, 'This application was already submitted');
  if (prev.handoff === 'unclear') throw new HttpError(409, notWhileUnclear);
  if (!prev.endedAt) throw new HttpError(409, 'This application is still running');
  const job = await loadMatchToApply(tx, userId, prev.matchId);
  if (job.closedAt) throw new HttpError(409, 'This job has been taken down');
  const [user] = await tx.select().from(users).where(eq(users.id, userId));
  await assertWithinCap(tx, userId, job.companyId, job.companyName, user!);

  const [row] = await tx.insert(applications).values({
    matchId: prev.matchId, mode: mode ?? prev.mode, resumeKey: prev.resumeKey, resumeName: prev.resumeName,
    coverLetterKey: prev.coverLetterKey, coverLetterName: prev.coverLetterName, title: prev.title, companyName: prev.companyName, url: prev.url,
    workSetup: prev.workSetup, salaryMin: prev.salaryMin, salaryMax: prev.salaryMax, location: prev.location,
    summary: prev.summary,
  }).returning({ id: applications.id });
  const drafts = await tx.select().from(applicationDrafts).where(eq(applicationDrafts.applicationId, oldId));
  if (drafts.length) {
    await tx.insert(applicationDrafts).values(drafts.map((d) => ({
      applicationId: row!.id, question: d.question, answer: d.answer, source: d.source,
      confidence: d.confidence, saveToBank: d.saveToBank, required: d.required,
    })));
  }
  // Only the new attempt stays in Needs you.
  await tx.update(applications).set({ dismissedAt: new Date() }).where(eq(applications.id, oldId));
  return row!.id;
}

export async function retryApply(
  db: Db, queue: JobQueue, events: AttemptEvents, userId: number, oldId: number,
): Promise<number> {
  const id = await db.transaction((tx) => copyAttempt(tx, userId, oldId));
  await queueAttempt(db, queue, events, id);
  return id;
}
