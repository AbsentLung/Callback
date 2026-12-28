import {
  type ApplicationDraft, type ApplicationListItem, approveApplicationSchema, idParamsSchema,
  patchApplicationDraftSchema,
} from '@callback/shared';
import { and, asc, eq, isNull, sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Db } from '../../db/client.js';
import {
  applicationAnswers, applicationDrafts, applications, matches, searchProfiles, userAnswers,
} from '../../db/schema/index.js';
import type { JobQueue } from '../../queue/jobQueue.js';
import { normalizeQuestion } from '../answers/normalize.js';
import { HttpError, notFound } from '../errors.js';
import { type AttemptEvents, endedBecause, endedBy } from './attemptEvents.js';
import { loadListItem } from './readRoutes.js';
import { copyAttempt, queueAttempt, retryApply } from './startApply.js';
import { endedFields, notWhileUnclear, unclearBecause } from './unclear.js';

type Deps = { db: Db; queue: JobQueue; events: AttemptEvents };
type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];
type Approved = { question: string; answer: string; saveToBank: boolean };

const draftParamsSchema = z.object({
  id: z.coerce.number().int().positive(),
  draftId: z.coerce.number().int().positive(),
});

async function ownAttempt(db: Db, userId: number, id: number) {
  const [row] = await db
    .select({
      appliedAt: applications.appliedAt, endedAt: applications.endedAt, dismissedAt: applications.dismissedAt,
      handoff: applications.handoff,
    })
    .from(applications)
    .innerJoin(matches, eq(matches.id, applications.matchId))
    .innerJoin(searchProfiles, eq(searchProfiles.id, matches.searchProfileId))
    .where(and(eq(applications.id, id), eq(searchProfiles.userId, userId)));
  if (!row) throw notFound('Application');
  return row;
}

// One saved answer per question (case-insensitive): approving again updates it rather than adding a second.
async function saveToBank(tx: Tx, userId: number, { question, answer }: Approved) {
  const [existing] = await tx
    .select({ id: userAnswers.id })
    .from(userAnswers)
    .where(and(eq(userAnswers.userId, userId), sql`lower(${userAnswers.question}) = lower(${question})`))
    .limit(1);
  if (existing) {
    await tx.update(userAnswers).set({ answer, approved: true }).where(eq(userAnswers.id, existing.id));
  } else {
    await tx.insert(userAnswers).values({ userId, question, answer, approved: true });
  }
}

type DraftRow = { question: string; answer: string | null; saveToBank: boolean };

// Every draft gets a row ('' when blank), or Apply would see it as new and send the user back to review.
export function withEveryDraft(drafts: DraftRow[], answers: Approved[]): Approved[] {
  const sent = new Map(answers.map((a) => [normalizeQuestion(a.question), a]));
  const rows = drafts.map((d) => {
    const a = sent.get(normalizeQuestion(d.question));
    return a ? { ...a, question: d.question } : { question: d.question, answer: d.answer?.trim() ?? '', saveToBank: d.saveToBank };
  });
  const drafted = new Set(drafts.map((d) => normalizeQuestion(d.question)));
  return [...rows, ...answers.filter((a) => !drafted.has(normalizeQuestion(a.question)))];
}

// What Apply's second pass fills: these replace any answers approved earlier for this attempt.
// A running attempt can only be approved while mode A waits for review. Moving the step off
// waitingForYou here means a second click gets a 409 instead of queuing a second job.
async function takeReview(tx: Tx, id: number): Promise<number> {
  const taken = await tx
    .update(applications)
    .set({ step: null, stepMessage: null, stepAt: null })
    .where(and(eq(applications.id, id), eq(applications.mode, 'A'), eq(applications.step, 'waitingForYou')))
    .returning({ id: applications.id });
  if (taken.length === 0) throw new HttpError(409, 'This application is not waiting for review');
  return id;
}

// An attempt that ended unsubmitted (e.g. a newQuestions handoff) gets a new mode A attempt to carry the answers.
async function recordApproval(db: Db, userId: number, oldId: number, approved: Approved[]): Promise<number> {
  return db.transaction(async (tx) => {
    // The user lock first, as retry and apply take it, so the two can't deadlock on the row lock.
    await tx.execute(sql`SELECT pg_advisory_xact_lock(${userId})`);
    const [attempt] = await tx
      .select({ endedAt: applications.endedAt })
      .from(applications)
      .where(eq(applications.id, oldId))
      .for('update');
    const id = attempt!.endedAt ? await copyAttempt(tx, userId, oldId, 'A') : await takeReview(tx, oldId);
    const drafts = await tx
      .select({
        question: applicationDrafts.question, answer: applicationDrafts.answer, saveToBank: applicationDrafts.saveToBank,
        required: applicationDrafts.required,
      })
      .from(applicationDrafts)
      .where(eq(applicationDrafts.applicationId, id))
      .orderBy(asc(applicationDrafts.id));
    const answers = withEveryDraft(drafts, approved);
    // withEveryDraft keeps the drafts first and in order, so index i is draft i.
    const blank = drafts.filter((d, i) => d.required && !answers[i]!.answer).map((d) => d.question);
    if (blank.length) throw new HttpError(400, `Answer every required question: ${blank.join('; ')}`);
    await tx.delete(applicationAnswers).where(eq(applicationAnswers.applicationId, id));
    if (answers.length) {
      await tx.insert(applicationAnswers).values(answers.map((a) => ({ applicationId: id, question: a.question, answer: a.answer })));
    }
    // A blank answer leaves the field empty on the form; it isn't worth saving.
    for (const a of answers) if (a.saveToBank && a.answer.trim()) await saveToBank(tx, userId, a);
    return id;
  });
}

export async function reviewRoutes(api: FastifyInstance, { db, queue, events }: Deps): Promise<void> {
  api.patch('/applications/:id/drafts/:draftId', async (req): Promise<ApplicationDraft> => {
    const { id, draftId } = draftParamsSchema.parse(req.params);
    const body = patchApplicationDraftSchema.parse(req.body);
    const attempt = await ownAttempt(db, req.userId, id);
    if (attempt.appliedAt) throw new HttpError(409, 'This application was already submitted');
    const answer = body.answer === undefined ? undefined : body.answer.trim() || null;
    const [draft] = await db
      .update(applicationDrafts)
      .set({ ...(answer !== undefined ? { answer } : {}), ...(body.saveToBank !== undefined ? { saveToBank: body.saveToBank } : {}) })
      .where(and(eq(applicationDrafts.id, draftId), eq(applicationDrafts.applicationId, id)))
      .returning({
        id: applicationDrafts.id, question: applicationDrafts.question, answer: applicationDrafts.answer,
        source: applicationDrafts.source, confidence: applicationDrafts.confidence, saveToBank: applicationDrafts.saveToBank,
        required: applicationDrafts.required,
      });
    if (!draft) throw notFound('Draft');
    return draft;
  });

  api.post('/applications/:id/retry', async (req, reply): Promise<ApplicationListItem> => {
    const { id } = idParamsSchema.parse(req.params);
    const newId = await retryApply(db, queue, events, req.userId, id);
    reply.status(202);
    return loadListItem(db, req.userId, newId);
  });

  api.post('/applications/:id/dismiss', async (req, reply) => {
    const { id } = idParamsSchema.parse(req.params);
    const attempt = await ownAttempt(db, req.userId, id);
    if (attempt.appliedAt) throw new HttpError(409, 'This application was already submitted');
    if (attempt.handoff === 'unclear') throw new HttpError(409, notWhileUnclear);
    const now = new Date();
    // A running attempt is cancelled first, so Apply stops and the company isn't blocked.
    const [cancelled] = await db
      .update(applications)
      .set({ cancelledAt: now, endedAt: now, ...endedFields(unclearBecause.cancelled) })
      .where(and(eq(applications.id, id), isNull(applications.endedAt)))
      .returning({ handoff: applications.handoff });
    if (cancelled) {
      await events.ended(id, endedBy(cancelled.handoff, endedBecause.dismissed, unclearBecause.cancelled), now);
      await queue.cancel('apply', { applicationId: id });
    }
    // An unclear attempt stays in Needs you until the user settles it, including one that just became unclear.
    const dismissed = await db
      .update(applications)
      .set({ dismissedAt: attempt.dismissedAt ?? now })
      .where(and(eq(applications.id, id), sql`${applications.handoff} IS DISTINCT FROM 'unclear'`))
      .returning({ id: applications.id });
    if (dismissed.length === 0) throw new HttpError(409, notWhileUnclear);
    return reply.status(204).send();
  });

  // The id may be new (see recordApproval), so the list item is returned.
  api.post('/applications/:id/approve', async (req, reply): Promise<ApplicationListItem> => {
    const { id } = idParamsSchema.parse(req.params);
    const { answers } = approveApplicationSchema.parse(req.body);
    const attempt = await ownAttempt(db, req.userId, id);
    if (attempt.appliedAt) throw new HttpError(409, 'This application was already submitted');
    if (attempt.handoff === 'unclear') throw new HttpError(409, notWhileUnclear);
    const target = await recordApproval(db, req.userId, id, answers.map((a) => ({ ...a, answer: a.answer.trim() })));
    // Apply's mode A sees saved answers and runs its fill-and-submit pass.
    await queueAttempt(db, queue, events, target);
    reply.status(202);
    return loadListItem(db, req.userId, target);
  });
}
