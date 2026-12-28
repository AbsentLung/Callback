import {
  type ApplicationDetail, type ApplicationListItem, type ApplicationStatus, type ApplicationsPage, applicationsQuerySchema,
  idParamsSchema,
} from '@callback/shared';
import { and, asc, count, desc, eq, gte, ilike, isNotNull, isNull, or, sql, type SQL } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Db } from '../../db/client.js';
import {
  applicationAnswers, applicationDrafts, applications, jobs, matches, searchProfiles, users,
} from '../../db/schema/index.js';
import { decodeCursor, encodeCursor } from '../cursor.js';
import { notFound } from '../errors.js';

const escapeLike = (q: string) => q.replace(/[\\%_]/g, (c) => `\\${c}`);

// JS dates carry milliseconds, Postgres microseconds; sort and page on the same rounded value.
const appliedMs = sql`date_trunc('milliseconds', ${applications.appliedAt})`;
const cursorSchema = z.object({ appliedAt: z.string().nullable(), id: z.number().int() });

const unanswered = sql<number>`(
  SELECT count(*)::int FROM ${applicationDrafts}
  WHERE ${applicationDrafts.applicationId} = ${applications.id} AND ${applicationDrafts.answer} IS NULL
    AND ${applicationDrafts.required}
)`;

const listColumns = {
  id: applications.id, title: applications.title, companyName: applications.companyName,
  mode: applications.mode, status: sql<ApplicationStatus>`CASE
    WHEN ${applications.endedAt} IS NOT NULL THEN 'stopped'
    WHEN ${applications.mode} = 'A' AND ${applications.step} = 'waitingForYou' THEN 'waitingForReview'
    ELSE 'running' END`,
  handoff: applications.handoff, error: applications.error, appliedAt: applications.appliedAt,
  location: applications.location, salaryMin: applications.salaryMin, salaryMax: applications.salaryMax,
  unansweredDrafts: unanswered,
};

const tabFilter = {
  needsYou: and(isNull(applications.appliedAt), isNull(applications.dismissedAt)),
  applied: isNotNull(applications.appliedAt),
};

function usersApplications(db: Db) {
  return db
    .select(listColumns)
    .from(applications)
    .innerJoin(matches, eq(matches.id, applications.matchId))
    .innerJoin(searchProfiles, eq(searchProfiles.id, matches.searchProfileId));
}

type ListRow = Awaited<ReturnType<typeof usersApplications>>[number];
const toItem = (r: ListRow): ApplicationListItem => ({ ...r, appliedAt: r.appliedAt?.toISOString() ?? null });

function after(tab: 'needsYou' | 'applied', c: z.infer<typeof cursorSchema>): SQL | undefined {
  if (tab === 'needsYou') return sql`${applications.id} < ${c.id}`;
  const at = sql`${c.appliedAt}::timestamptz`;
  return or(sql`${appliedMs} < ${at}`, and(sql`${appliedMs} = ${at}`, sql`${applications.id} < ${c.id}`));
}

async function tabCounts(db: Db, userId: number): Promise<ApplicationsPage['counts']> {
  const countOf = async (filter: SQL | undefined) => {
    const [row] = await db
      .select({ n: count() })
      .from(applications)
      .innerJoin(matches, eq(matches.id, applications.matchId))
      .innerJoin(searchProfiles, eq(searchProfiles.id, matches.searchProfileId))
      .where(and(eq(searchProfiles.userId, userId), filter));
    return row!.n;
  };
  return { needsYou: await countOf(tabFilter.needsYou), applied: await countOf(tabFilter.applied) };
}

// Submitted applications to this company inside the user's cap window, matched by companyId.
async function capUsed(db: Db, userId: number, applicationId: number): Promise<number> {
  const [target] = await db
    .select({ companyId: jobs.companyId, capDays: users.companyCapDays })
    .from(applications)
    .innerJoin(matches, eq(matches.id, applications.matchId))
    .innerJoin(jobs, eq(jobs.id, matches.jobId))
    .innerJoin(users, eq(users.id, userId))
    .where(eq(applications.id, applicationId));
  if (!target) return 0;
  const [row] = await db
    .select({ n: count() })
    .from(applications)
    .innerJoin(matches, eq(matches.id, applications.matchId))
    .innerJoin(jobs, eq(jobs.id, matches.jobId))
    .innerJoin(searchProfiles, eq(searchProfiles.id, matches.searchProfileId))
    .where(and(
      eq(searchProfiles.userId, userId),
      eq(jobs.companyId, target.companyId),
      gte(applications.appliedAt, sql`now() - make_interval(days => ${target.capDays})`),
    ));
  return row!.n;
}

// One row in list shape: what apply and retry return, so the app can add it to the list as-is.
export async function loadListItem(db: Db, userId: number, id: number): Promise<ApplicationListItem> {
  const [row] = await usersApplications(db).where(and(eq(applications.id, id), eq(searchProfiles.userId, userId)));
  if (!row) throw notFound('Application');
  return toItem(row);
}

async function loadDetail(db: Db, userId: number, id: number): Promise<ApplicationDetail> {
  const [row] = await db
    .select({
      ...listColumns, matchId: applications.matchId, url: applications.url,
      workSetup: applications.workSetup, summary: applications.summary,
      coverLetterKey: applications.coverLetterKey, resumeName: applications.resumeName,
    })
    .from(applications)
    .innerJoin(matches, eq(matches.id, applications.matchId))
    .innerJoin(searchProfiles, eq(searchProfiles.id, matches.searchProfileId))
    .where(and(eq(applications.id, id), eq(searchProfiles.userId, userId)));
  if (!row) throw notFound('Application');
  const [answers, drafts, used] = await Promise.all([
    db.select({ id: applicationAnswers.id, question: applicationAnswers.question, answer: applicationAnswers.answer })
      .from(applicationAnswers).where(eq(applicationAnswers.applicationId, id)).orderBy(asc(applicationAnswers.id)),
    // Once submitted, answers holds what was sent and drafts no longer matter.
    row.appliedAt ? Promise.resolve([]) : db
      .select({
        id: applicationDrafts.id, question: applicationDrafts.question, answer: applicationDrafts.answer,
        source: applicationDrafts.source, confidence: applicationDrafts.confidence,
        saveToBank: applicationDrafts.saveToBank, required: applicationDrafts.required,
      })
      .from(applicationDrafts).where(eq(applicationDrafts.applicationId, id)).orderBy(asc(applicationDrafts.id)),
    capUsed(db, userId, id),
  ]);
  const { coverLetterKey, ...rest } = row;
  return {
    ...toItem(rest), matchId: rest.matchId, url: rest.url, workSetup: rest.workSetup,
    summary: rest.summary, resumeName: rest.resumeName, hasCoverLetter: coverLetterKey !== null,
    capUsed: used, answers, drafts,
  };
}

export async function readRoutes(api: FastifyInstance, { db }: { db: Db }): Promise<void> {
  api.get('/applications', async (req): Promise<ApplicationsPage> => {
    const q = applicationsQuerySchema.parse(req.query);
    const cursor = decodeCursor(q.cursor, cursorSchema);
    const text = q.q ? `%${escapeLike(q.q)}%` : null;
    const order = q.tab === 'applied'
      ? [desc(appliedMs), desc(applications.id)]
      : [desc(applications.id)];
    const rows = await usersApplications(db)
      .where(and(
        eq(searchProfiles.userId, req.userId),
        tabFilter[q.tab],
        text ? or(ilike(applications.title, text), ilike(applications.companyName, text)) : undefined,
        cursor ? after(q.tab, cursor) : undefined,
      ))
      .orderBy(...order)
      .limit(q.limit + 1);
    const page = rows.slice(0, q.limit);
    const last = page.at(-1);
    const nextCursor = rows.length > q.limit && last
      ? encodeCursor({ appliedAt: last.appliedAt?.toISOString() ?? null, id: last.id })
      : null;
    return { items: page.map(toItem), nextCursor, counts: await tabCounts(db, req.userId) };
  });

  api.get('/applications/:id', async (req) =>
    loadDetail(db, req.userId, idParamsSchema.parse(req.params).id));
}
