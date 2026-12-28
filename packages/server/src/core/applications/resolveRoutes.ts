import { type ApplicationListItem, idParamsSchema, resolveApplicationSchema } from '@callback/shared';
import { and, eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import type { Db } from '../../db/client.js';
import { applications, matches, searchProfiles } from '../../db/schema/index.js';
import { HttpError, notFound } from '../errors.js';
import { loadListItem } from './readRoutes.js';

export const notSubmittedError = "You said this didn't go through";

// The user says whether an unclear attempt went through. Submitted counts it as applied from when it
// ended; not submitted clears the handoff so retry works again, and keeps the user's answer as the reason.
async function resolve(db: Db, userId: number, id: number, submitted: boolean): Promise<void> {
  await db.transaction(async (tx) => {
    const [row] = await tx
      .select({ handoff: applications.handoff, endedAt: applications.endedAt, matchId: applications.matchId })
      .from(applications)
      .innerJoin(matches, eq(matches.id, applications.matchId))
      .innerJoin(searchProfiles, eq(searchProfiles.id, matches.searchProfileId))
      .where(and(eq(applications.id, id), eq(searchProfiles.userId, userId)))
      .for('update', { of: applications });
    if (!row) throw notFound('Application');
    if (row.handoff !== 'unclear') throw new HttpError(409, 'This application is not waiting to be settled');
    await tx
      .update(applications)
      .set({ handoff: null, ...(submitted ? { appliedAt: row.endedAt } : { error: notSubmittedError }) })
      .where(eq(applications.id, id));
    if (submitted) await tx.update(matches).set({ state: 'applied' }).where(eq(matches.id, row.matchId));
  });
}

export async function resolveRoutes(api: FastifyInstance, { db }: { db: Db }): Promise<void> {
  api.post('/applications/:id/resolve', async (req): Promise<ApplicationListItem> => {
    const { id } = idParamsSchema.parse(req.params);
    const { submitted } = resolveApplicationSchema.parse(req.body);
    await resolve(db, req.userId, id, submitted);
    return loadListItem(db, req.userId, id);
  });
}
