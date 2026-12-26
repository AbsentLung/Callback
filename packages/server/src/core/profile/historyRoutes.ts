import {
  createEducationSchema, createWorkHistorySchema, type Education, idParamsSchema,
  patchEducationSchema, patchWorkHistorySchema, type WorkHistory,
} from '@callback/shared';
import { and, desc, eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import type { Db } from '../../db/client.js';
import { userEducation, userWorkHistory } from '../../db/schema/index.js';
import { notFound } from '../errors.js';

type EducationRow = typeof userEducation.$inferSelect;

// numeric comes back from pg as a string.
function toEducation({ userId: _userId, gpa, ...rest }: EducationRow): Education {
  return { ...rest, gpa: gpa === null ? null : Number(gpa) };
}

function gpaColumn<T extends { gpa?: number | null }>(v: T) {
  return { ...v, gpa: v.gpa === undefined || v.gpa === null ? v.gpa : String(v.gpa) };
}

async function workHistoryRoutes(api: FastifyInstance, db: Db): Promise<void> {
  const own = (userId: number, id: number) =>
    and(eq(userWorkHistory.userId, userId), eq(userWorkHistory.id, id));
  const columns = {
    id: userWorkHistory.id, company: userWorkHistory.company, title: userWorkHistory.title,
    startDate: userWorkHistory.startDate, endDate: userWorkHistory.endDate,
  };

  api.get('/me/work-history', async (req): Promise<WorkHistory[]> =>
    db
      .select(columns)
      .from(userWorkHistory)
      .where(eq(userWorkHistory.userId, req.userId))
      .orderBy(desc(userWorkHistory.startDate), desc(userWorkHistory.id)),
  );

  api.post('/me/work-history', async (req, reply): Promise<WorkHistory> => {
    const input = createWorkHistorySchema.parse(req.body);
    const [row] = await db
      .insert(userWorkHistory)
      .values({ userId: req.userId, ...input })
      .returning(columns);
    reply.status(201);
    return row!;
  });

  api.patch('/me/work-history/:id', async (req): Promise<WorkHistory> => {
    const { id } = idParamsSchema.parse(req.params);
    const patch = patchWorkHistorySchema.parse(req.body);
    const [row] = await db
      .update(userWorkHistory)
      .set(patch)
      .where(own(req.userId, id))
      .returning(columns);
    if (!row) throw notFound('Work history entry');
    return row;
  });

  api.delete('/me/work-history/:id', async (req, reply) => {
    const { id } = idParamsSchema.parse(req.params);
    const deleted = await db.delete(userWorkHistory).where(own(req.userId, id)).returning();
    if (deleted.length === 0) throw notFound('Work history entry');
    return reply.status(204).send();
  });
}

async function educationRoutes(api: FastifyInstance, db: Db): Promise<void> {
  const own = (userId: number, id: number) =>
    and(eq(userEducation.userId, userId), eq(userEducation.id, id));

  api.get('/me/education', async (req): Promise<Education[]> => {
    const rows = await db
      .select()
      .from(userEducation)
      .where(eq(userEducation.userId, req.userId))
      .orderBy(desc(userEducation.startDate), desc(userEducation.id));
    return rows.map(toEducation);
  });

  api.post('/me/education', async (req, reply): Promise<Education> => {
    const input = createEducationSchema.parse(req.body);
    const [row] = await db
      .insert(userEducation)
      .values({ userId: req.userId, ...gpaColumn(input) })
      .returning();
    reply.status(201);
    return toEducation(row!);
  });

  api.patch('/me/education/:id', async (req): Promise<Education> => {
    const { id } = idParamsSchema.parse(req.params);
    const patch = patchEducationSchema.parse(req.body);
    const [row] = await db
      .update(userEducation)
      .set(gpaColumn(patch))
      .where(own(req.userId, id))
      .returning();
    if (!row) throw notFound('Education entry');
    return toEducation(row);
  });

  api.delete('/me/education/:id', async (req, reply) => {
    const { id } = idParamsSchema.parse(req.params);
    const deleted = await db.delete(userEducation).where(own(req.userId, id)).returning();
    if (deleted.length === 0) throw notFound('Education entry');
    return reply.status(204).send();
  });
}

export async function historyRoutes(api: FastifyInstance, { db }: { db: Db }): Promise<void> {
  await workHistoryRoutes(api, db);
  await educationRoutes(api, db);
}
