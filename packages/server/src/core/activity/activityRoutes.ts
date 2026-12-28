import { type ActivityItem, type ActivityPage, activityQuerySchema } from '@callback/shared';
import { and, desc, eq, lt, sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Db } from '../../db/client.js';
import {
  applications, companies, jobs, searchProfiles, sources, userActivity,
} from '../../db/schema/index.js';
import { decodeCursor, encodeCursor } from '../cursor.js';

// Ids follow insert order, so they page newest first without timestamp ties.
const cursorSchema = z.object({ id: z.number().int() });

export async function activityRoutes(api: FastifyInstance, { db }: { db: Db }): Promise<void> {
  api.get('/activity', async (req): Promise<ActivityPage> => {
    const q = activityQuerySchema.parse(req.query);
    const cursor = decodeCursor(q.cursor, cursorSchema);
    const rows = await db
      .select({
        id: userActivity.id, at: userActivity.at, kind: userActivity.kind, message: userActivity.message,
        count: userActivity.count, step: userActivity.step, handoff: userActivity.handoff,
        applicationId: userActivity.applicationId, searchProfileId: userActivity.searchProfileId,
        jobId: userActivity.jobId, sourceId: userActivity.sourceId,
        // An application keeps its own snapshot of the job, so prefer it.
        jobTitle: sql<string | null>`coalesce(${applications.title}, ${jobs.title})`,
        companyName: sql<string | null>`coalesce(${applications.companyName}, ${companies.name})`,
        searchProfileName: searchProfiles.name, sourceName: sources.name,
      })
      .from(userActivity)
      .leftJoin(applications, eq(applications.id, userActivity.applicationId))
      .leftJoin(jobs, eq(jobs.id, userActivity.jobId))
      .leftJoin(companies, eq(companies.id, jobs.companyId))
      .leftJoin(searchProfiles, eq(searchProfiles.id, userActivity.searchProfileId))
      .leftJoin(sources, eq(sources.id, userActivity.sourceId))
      .where(and(
        eq(userActivity.userId, req.userId),
        q.kind ? eq(userActivity.kind, q.kind) : undefined,
        cursor ? lt(userActivity.id, cursor.id) : undefined,
      ))
      .orderBy(desc(userActivity.id))
      .limit(q.limit + 1);
    const page = rows.slice(0, q.limit);
    const items: ActivityItem[] = page.map((r) => ({ ...r, at: r.at.toISOString() }));
    const last = page.at(-1);
    return { items, nextCursor: rows.length > q.limit && last ? encodeCursor({ id: last.id }) : null };
  });
}
