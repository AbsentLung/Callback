import {
  type ApplyResult, applyResultSchema, type ApplyTarget, type ApprovedAnswers, draftAnswersRequestSchema,
  type DraftAnswersResponse, idParamsSchema, progressEventSchema,
} from '@callback/shared';
import { and, asc, eq, isNull } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import type { Db } from '../../db/client.js';
import {
  applicationAnswers, applications, companyBoards, jobs, matches, searchProfiles, sources, users,
} from '../../db/schema/index.js';
import { HttpError, notFound } from '../errors.js';
import type { LlmProvider } from '../../llm/llm.js';
import { type AttemptEvents, type EndedWhy, endedBecause } from '../applications/attemptEvents.js';
import { draftAnswers } from './draftAnswers.js';
import { requireServiceToken } from './serviceToken.js';

type Deps = { db: Db; llm: LlmProvider; serviceToken: string; events: AttemptEvents };

// Apply calls these as a service, so they look the attempt up by id, not by the signed-in user.
async function loadTarget(db: Db, id: number) {
  const [row] = await db
    .select({
      mode: applications.mode, url: applications.url, resumeKey: applications.resumeKey,
      resumeName: applications.resumeName, coverLetterKey: applications.coverLetterKey,
      coverLetterName: applications.coverLetterName, autopilot: users.autopilot, matchId: applications.matchId,
      userId: users.id, endedAt: applications.endedAt, source: sources.name, sourceId: jobs.sourceId,
      externalId: jobs.externalId, companyId: jobs.companyId,
    })
    .from(applications)
    .innerJoin(matches, eq(matches.id, applications.matchId))
    .innerJoin(jobs, eq(jobs.id, matches.jobId))
    .innerJoin(sources, eq(sources.id, jobs.sourceId))
    .innerJoin(searchProfiles, eq(searchProfiles.id, matches.searchProfileId))
    .innerJoin(users, eq(users.id, searchProfiles.userId))
    .where(eq(applications.id, id));
  if (!row) throw notFound('Application');
  return row;
}

// With two boards on one source, we can't tell which one posted the job.
async function boardToken(db: Db, companyId: number, sourceId: number): Promise<string | null> {
  const boards = await db
    .select({ boardToken: companyBoards.boardToken })
    .from(companyBoards)
    .where(and(eq(companyBoards.companyId, companyId), eq(companyBoards.sourceId, sourceId)))
    .limit(2);
  return boards.length === 1 ? boards[0]!.boardToken : null;
}

function resultFields(result: ApplyResult, now: Date) {
  switch (result.outcome) {
    case 'submitted':
      return { appliedAt: new Date(result.appliedAt), endedAt: now };
    case 'failed':
      return { error: result.error, endedAt: now };
    case 'handoff':
      return { handoff: result.handoff, endedAt: now };
    case 'unclear':
      return { handoff: 'unclear' as const, error: result.reason, endedAt: now };
    case 'dryRun':
      return { endedAt: now };
    // Still running, so the company stays blocked; the step tells approve it's ready.
    case 'awaitingApproval':
      return { step: 'waitingForYou' as const, stepMessage: 'Ready for review', stepAt: now };
  }
}

function whyEnded(result: ApplyResult): EndedWhy {
  switch (result.outcome) {
    case 'submitted': return endedBecause.submitted;
    case 'dryRun': return endedBecause.dryRun;
    case 'failed': return endedBecause.failed(result.error);
    case 'handoff': return endedBecause.handoff(result.handoff);
    case 'unclear': return endedBecause.unclear(result.reason);
    case 'awaitingApproval': throw new Error('awaitingApproval does not end an attempt');
  }
}

async function recordResult(db: Db, events: AttemptEvents, id: number, matchId: number, result: ApplyResult) {
  const fields = resultFields(result, new Date());
  await db.transaction(async (tx) => {
    const [attempt] = await tx
      .select({ endedAt: applications.endedAt })
      .from(applications)
      .where(eq(applications.id, id))
      .for('update');
    // A cancel may have ended it while Apply was still working.
    if (attempt!.endedAt) throw new HttpError(409, 'This application has already ended');
    await tx.update(applications).set(fields).where(and(eq(applications.id, id), isNull(applications.endedAt)));
    if (result.outcome === 'submitted') {
      await tx.update(matches).set({ state: 'applied' }).where(eq(matches.id, matchId));
    }
  });
  if ('endedAt' in fields) await events.ended(id, whyEnded(result), fields.endedAt);
  else await events.progress(id, { step: fields.step, message: fields.stepMessage, at: fields.stepAt.toISOString() });
}

export async function internalRoutes(api: FastifyInstance, { db, llm, serviceToken, events }: Deps): Promise<void> {
  requireServiceToken(api, serviceToken);

  api.get('/applications/:id', async (req): Promise<ApplyTarget> => {
    const t = await loadTarget(db, idParamsSchema.parse(req.params).id);
    return {
      mode: t.mode, url: t.url, resumeKey: t.resumeKey, resumeName: t.resumeName, autopilot: t.autopilot,
      source: t.source, externalId: t.externalId, boardToken: await boardToken(db, t.companyId, t.sourceId),
      coverLetterKey: t.coverLetterKey, coverLetterName: t.coverLetterName,
    };
  });

  api.get('/applications/:id/answers', async (req): Promise<ApprovedAnswers> => {
    const { id } = idParamsSchema.parse(req.params);
    const [attempt] = await db
      .select({ appliedAt: applications.appliedAt })
      .from(applications)
      .where(eq(applications.id, id));
    if (!attempt) throw notFound('Application');
    const answers = await db
      .select({ question: applicationAnswers.question, answer: applicationAnswers.answer })
      .from(applicationAnswers)
      .where(eq(applicationAnswers.applicationId, id))
      .orderBy(asc(applicationAnswers.id));
    return { appliedAt: attempt.appliedAt?.toISOString() ?? null, answers };
  });

  api.post('/applications/:id/draft-answers', async (req): Promise<DraftAnswersResponse> => {
    const { id } = idParamsSchema.parse(req.params);
    const { questions } = draftAnswersRequestSchema.parse(req.body);
    const target = await loadTarget(db, id);
    if (target.endedAt) throw new HttpError(409, 'This application has already ended');
    return { answers: await draftAnswers(db, llm, target.userId, id, questions) };
  });

  api.post('/applications/:id/progress', async (req, reply) => {
    const { id } = idParamsSchema.parse(req.params);
    const event = progressEventSchema.parse(req.body);
    const updated = await db
      .update(applications)
      .set({ step: event.step, stepMessage: event.message, stepAt: new Date(event.at) })
      .where(and(eq(applications.id, id), isNull(applications.endedAt)))
      .returning({ id: applications.id });
    if (updated.length === 0) {
      await loadTarget(db, id);
      throw new HttpError(409, 'This application has already ended');
    }
    await events.progress(id, event);
    return reply.status(204).send();
  });

  api.post('/applications/:id/result', async (req, reply) => {
    const { id } = idParamsSchema.parse(req.params);
    const result = applyResultSchema.parse(req.body);
    const { matchId } = await loadTarget(db, id);
    await recordResult(db, events, id, matchId, result);
    return reply.status(204).send();
  });
}
