import { type ApplicationListItem, applyRequestSchema, idParamsSchema } from '@callback/shared';
import { and, eq, isNull } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import type { Db } from '../../db/client.js';
import { applications, matches, searchProfiles } from '../../db/schema/index.js';
import type { JobQueue } from '../../queue/jobQueue.js';
import { HttpError, notFound } from '../errors.js';
import { type AttemptEvents, endedBecause, endedBy } from './attemptEvents.js';
import { loadListItem } from './readRoutes.js';
import { startApply } from './startApply.js';
import { endedFields, unclearBecause } from './unclear.js';

type Deps = { db: Db; queue: JobQueue; events: AttemptEvents };

// Applications belong to the user through match → search profile.
export async function ownApplication(db: Db, userId: number, id: number) {
  const [row] = await db
    .select({ id: applications.id, endedAt: applications.endedAt })
    .from(applications)
    .innerJoin(matches, eq(matches.id, applications.matchId))
    .innerJoin(searchProfiles, eq(searchProfiles.id, matches.searchProfileId))
    .where(and(eq(applications.id, id), eq(searchProfiles.userId, userId)));
  if (!row) throw notFound('Application');
  return row;
}

export async function applyRoutes(api: FastifyInstance, { db, queue, events }: Deps): Promise<void> {
  api.post('/matches/:id/apply', async (req, reply): Promise<ApplicationListItem> => {
    const { id: matchId } = idParamsSchema.parse(req.params);
    const { mode } = applyRequestSchema.parse(req.body ?? {});
    const id = await startApply(db, queue, events, req.userId, matchId, mode);
    reply.status(201);
    return loadListItem(db, req.userId, id);
  });

  api.post('/applications/:id/cancel', async (req, reply) => {
    const { id } = idParamsSchema.parse(req.params);
    const attempt = await ownApplication(db, req.userId, id);
    if (attempt.endedAt) throw new HttpError(409, 'This application has already finished');
    const now = new Date();
    // endedAt IS NULL guards against Apply finishing it between the read and this write.
    const [updated] = await db
      .update(applications)
      .set({ cancelledAt: now, endedAt: now, ...endedFields(unclearBecause.cancelled) })
      .where(and(eq(applications.id, id), isNull(applications.endedAt)))
      .returning({ handoff: applications.handoff });
    if (!updated) throw new HttpError(409, 'This application has already finished');
    await events.ended(id, endedBy(updated.handoff, endedBecause.cancelled, unclearBecause.cancelled), now);
    await queue.cancel('apply', { applicationId: id });
    return reply.status(204).send();
  });
}
