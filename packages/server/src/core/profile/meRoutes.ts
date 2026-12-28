import { type MeView, patchMeSchema, type UserQuestions, userQuestionsSchema } from '@callback/shared';
import { eq, sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import type { Db } from '../../db/client.js';
import { locations, userQuestions, users } from '../../db/schema/index.js';
import { ancestorPaths } from '../jobs/picklistRoutes.js';
import { HttpError, notFound } from '../errors.js';

const unanswered: UserQuestions = {
  workAuthorized: null, needsSponsorship: null, desiredSalary: null, startDate: null,
  noticeDays: null, willingToRelocate: null, canCommute: null, gender: null, race: null,
  veteran: null, disability: null,
};

const withoutUserId = ({ userId: _userId, ...answers }: typeof userQuestions.$inferSelect) =>
  answers;

async function homeLocation(db: Db, id: number | null): Promise<MeView['homeLocation']> {
  if (id === null) return null;
  const [place] = await db.select({ id: locations.id, name: locations.name, kind: locations.kind })
    .from(locations).where(eq(locations.id, id));
  if (!place) return null;
  return { ...place, path: (await ancestorPaths(db, [id])).get(id)! };
}

export async function loadMe(db: Db, userId: number): Promise<MeView> {
  const [row] = await db.select().from(users).where(eq(users.id, userId));
  if (!row) throw notFound('User');
  const { resumeKey, resumeUploadedAt, onboardedAt, ...rest } = row;
  return {
    ...rest, hasResume: resumeKey !== null, resumeUploadedAt: resumeUploadedAt?.toISOString() ?? null,
    onboardedAt: onboardedAt?.toISOString() ?? null,
    homeLocation: await homeLocation(db, row.homeLocationId),
  };
}

async function assertLocationExists(db: Db, id: number): Promise<void> {
  const [row] = await db.select({ id: locations.id }).from(locations).where(eq(locations.id, id));
  if (!row) throw new HttpError(400, 'Unknown location');
}

export async function meRoutes(api: FastifyInstance, { db }: { db: Db }): Promise<void> {
  api.get('/me', async (req) => loadMe(db, req.userId));

  api.patch('/me', async (req) => {
    const { onboarded, ...patch } = patchMeSchema.parse(req.body);
    if (patch.homeLocationId) await assertLocationExists(db, patch.homeLocationId);
    await db.update(users)
      .set({ ...patch, ...(onboarded ? { onboardedAt: sql`coalesce(${users.onboardedAt}, now())` } : {}) })
      .where(eq(users.id, req.userId));
    return loadMe(db, req.userId);
  });

  api.get('/me/questions', async (req): Promise<UserQuestions> => {
    const [row] = await db.select().from(userQuestions).where(eq(userQuestions.userId, req.userId));
    return row ? withoutUserId(row) : unanswered;
  });

  api.put('/me/questions', async (req) => {
    const answers = userQuestionsSchema.parse(req.body);
    await db
      .insert(userQuestions)
      .values({ userId: req.userId, ...answers })
      .onConflictDoUpdate({ target: userQuestions.userId, set: answers });
    return answers;
  });
}
