import { addUserSkillSchema, type AddUserSkill, type UserSkill } from '@callback/shared';
import { and, asc, eq, sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Db } from '../../db/client.js';
import { skills, userSkills } from '../../db/schema/index.js';
import { HttpError, notFound } from '../errors.js';

const skillParamsSchema = z.object({ skillId: z.coerce.number().int().positive() });

// Reuse an existing skill whatever its casing, so "typescript" doesn't fork "TypeScript".
async function findOrCreateSkill(db: Db, name: string): Promise<{ id: number; name: string }> {
  const match = sql`lower(${skills.name}) = lower(${name})`;
  const [existing] = await db.select().from(skills).where(match);
  if (existing) return existing;
  await db.insert(skills).values({ name }).onConflictDoNothing();
  const [created] = await db.select().from(skills).where(match);
  if (!created) throw new Error(`failed to create skill ${name}`);
  return created;
}

async function resolveSkill(db: Db, input: AddUserSkill): Promise<{ id: number; name: string }> {
  if ('name' in input) return findOrCreateSkill(db, input.name);
  const [skill] = await db.select().from(skills).where(eq(skills.id, input.skillId));
  if (!skill) throw new HttpError(400, 'Unknown skill');
  return skill;
}

export async function skillRoutes(api: FastifyInstance, { db }: { db: Db }): Promise<void> {
  api.get('/me/skills', async (req): Promise<UserSkill[]> =>
    db
      .select({ skillId: skills.id, name: skills.name, years: userSkills.years })
      .from(userSkills)
      .innerJoin(skills, eq(skills.id, userSkills.skillId))
      .where(eq(userSkills.userId, req.userId))
      .orderBy(asc(skills.name)),
  );

  // Adding a skill you already have updates its years instead of failing.
  api.post('/me/skills', async (req, reply): Promise<UserSkill> => {
    const input = addUserSkillSchema.parse(req.body);
    const skill = await resolveSkill(db, input);
    await db
      .insert(userSkills)
      .values({ userId: req.userId, skillId: skill.id, years: input.years })
      .onConflictDoUpdate({
        target: [userSkills.userId, userSkills.skillId],
        set: { years: input.years },
      });
    reply.status(201);
    return { skillId: skill.id, name: skill.name, years: input.years };
  });

  api.delete('/me/skills/:skillId', async (req, reply) => {
    const { skillId } = skillParamsSchema.parse(req.params);
    const deleted = await db
      .delete(userSkills)
      .where(and(eq(userSkills.userId, req.userId), eq(userSkills.skillId, skillId)))
      .returning();
    if (deleted.length === 0) throw notFound('Skill');
    return reply.status(204).send();
  });
}
