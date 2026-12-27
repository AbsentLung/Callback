import {
  type Answer, createAnswerSchema, idParamsSchema, patchAnswerSchema, searchQuerySchema,
} from '@callback/shared';
import { and, desc, eq, ne, sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import type { Db } from '../../db/client.js';
import { userAnswers } from '../../db/schema/index.js';
import { HttpError, notFound } from '../errors.js';

const listLimit = 50;
// word_similarity suits a short query against a long question; 0.3 still catches typos.
const minSimilarity = 0.3;

const columns = {
  id: userAnswers.id,
  question: userAnswers.question,
  answer: userAnswers.answer,
  approved: userAnswers.approved,
  firstUsedAt: userAnswers.firstUsedAt,
};

type Row = { id: number; question: string; answer: string; approved: boolean; firstUsedAt: Date | null };
const toAnswer = (r: Row): Answer => ({ ...r, firstUsedAt: r.firstUsedAt?.toISOString() ?? null });

const escapeLike = (q: string) => q.replace(/[\\%_]/g, (c) => `\\${c}`);

function search(db: Db, userId: number, q: string | undefined) {
  const mine = eq(userAnswers.userId, userId);
  if (!q) return db.select(columns).from(userAnswers).where(mine).orderBy(desc(userAnswers.id)).limit(listLimit);
  const score = sql`word_similarity(${q}, ${userAnswers.question})`;
  const hit = sql`(${score} >= ${minSimilarity} OR ${userAnswers.question} ILIKE ${`%${escapeLike(q)}%`})`;
  return db
    .select(columns)
    .from(userAnswers)
    .where(and(mine, hit))
    .orderBy(desc(score), desc(userAnswers.id))
    .limit(listLimit);
}

// One saved answer per question (ignoring case and spacing), so drafting never has to pick.
async function assertQuestionFree(db: Db, userId: number, question: string, exceptId?: number) {
  const [dupe] = await db
    .select({ id: userAnswers.id })
    .from(userAnswers)
    .where(and(
      eq(userAnswers.userId, userId),
      sql`lower(${userAnswers.question}) = lower(${question})`,
      exceptId === undefined ? undefined : ne(userAnswers.id, exceptId),
    ))
    .limit(1);
  if (dupe) throw new HttpError(409, 'You already have a saved answer for this question');
}

export async function answerRoutes(api: FastifyInstance, { db }: { db: Db }): Promise<void> {
  const own = (userId: number, id: number) => and(eq(userAnswers.userId, userId), eq(userAnswers.id, id));

  api.get('/answers', async (req): Promise<Answer[]> => {
    const { q } = searchQuerySchema.parse(req.query);
    return (await search(db, req.userId, q)).map(toAnswer);
  });

  api.post('/answers', async (req, reply): Promise<Answer> => {
    const input = createAnswerSchema.parse(req.body);
    await assertQuestionFree(db, req.userId, input.question);
    const [row] = await db
      .insert(userAnswers)
      .values({ ...input, userId: req.userId, approved: true })
      .returning(columns);
    reply.status(201);
    return toAnswer(row!);
  });

  api.patch('/answers/:id', async (req): Promise<Answer> => {
    const { id } = idParamsSchema.parse(req.params);
    const patch = patchAnswerSchema.parse(req.body);
    if (patch.question) await assertQuestionFree(db, req.userId, patch.question, id);
    const [row] = await db.update(userAnswers).set(patch).where(own(req.userId, id)).returning(columns);
    if (!row) throw notFound('Answer');
    return toAnswer(row);
  });

  api.delete('/answers/:id', async (req, reply) => {
    const { id } = idParamsSchema.parse(req.params);
    const deleted = await db.delete(userAnswers).where(own(req.userId, id)).returning({ id: userAnswers.id });
    if (deleted.length === 0) throw notFound('Answer');
    return reply.status(204).send();
  });
}
