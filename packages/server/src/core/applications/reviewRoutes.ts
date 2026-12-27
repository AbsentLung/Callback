import {
  type ApplicationDraft, type ApplicationListItem, idParamsSchema, patchApplicationDraftSchema,
} from '@callback/shared';
import { and, eq, isNull } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Db } from '../../db/client.js';
import { applicationDrafts, applications, matches, searchProfiles } from '../../db/schema/index.js';
import type { JobQueue } from '../../queue/jobQueue.js';
import { HttpError, notFound } from '../errors.js';
import { loadListItem } from './readRoutes.js';
import { retryApply } from './startApply.js';

type Deps = { db: Db; queue: JobQueue };

const draftParamsSchema = z.object({
  id: z.coerce.number().int().positive(),
  draftId: z.coerce.number().int().positive(),
});

async function ownAttempt(db: Db, userId: number, id: number) {
  const [row] = await db
    .select({ appliedAt: applications.appliedAt, endedAt: applications.endedAt, dismissedAt: applications.dismissedAt })
    .from(applications)
    .innerJoin(matches, eq(matches.id, applications.matchId))
    .innerJoin(searchProfiles, eq(searchProfiles.id, matches.searchProfileId))
    .where(and(eq(applications.id, id), eq(searchProfiles.userId, userId)));
  if (!row) throw notFound('Application');
  return row;
}

export async function reviewRoutes(api: FastifyInstance, { db, queue }: Deps): Promise<void> {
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
      });
    if (!draft) throw notFound('Draft');
    return draft;
  });

  api.post('/applications/:id/retry', async (req, reply): Promise<ApplicationListItem> => {
    const { id } = idParamsSchema.parse(req.params);
    const newId = await retryApply(db, queue, req.userId, id);
    reply.status(202);
    return loadListItem(db, req.userId, newId);
  });

  api.post('/applications/:id/dismiss', async (req, reply) => {
    const { id } = idParamsSchema.parse(req.params);
    const attempt = await ownAttempt(db, req.userId, id);
    if (attempt.appliedAt) throw new HttpError(409, 'This application was already submitted');
    const now = new Date();
    // A running attempt is cancelled first, so Apply stops and the company isn't blocked.
    const cancelled = await db
      .update(applications)
      .set({ cancelledAt: now, endedAt: now })
      .where(and(eq(applications.id, id), isNull(applications.endedAt)))
      .returning({ id: applications.id });
    if (cancelled.length) await queue.cancel('apply', { applicationId: id });
    await db.update(applications).set({ dismissedAt: attempt.dismissedAt ?? now }).where(eq(applications.id, id));
    return reply.status(204).send();
  });
}
