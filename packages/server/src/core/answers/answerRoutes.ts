import {
  type AnswersPage, answersQuerySchema, type BankAnswer, createAnswerSchema, idParamsSchema, patchAnswerSchema,
} from '@callback/shared';
import { and, desc, eq, lt, ne, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { FastifyInstance } from 'fastify';
import type { Db } from '../../db/client.js';
import { userAnswers } from '../../db/schema/index.js';
import { decodeCursor, encodeCursor } from '../cursor.js';
import { HttpError, notFound } from '../errors.js';

// word_similarity suits a short query against a long question or answer; 0.3 still catches typos.
const minSimilarity = 0.3;

const columns = {
  id: userAnswers.id,
  question: userAnswers.question,
  answer: userAnswers.answer,
  approved: userAnswers.approved,
  firstUsedAt: userAnswers.firstUsedAt,
  createdAt: userAnswers.createdAt,
};

type Row = {
  id: number; question: string; answer: string; approved: boolean; firstUsedAt: Date | null; createdAt: Date;
};
const toAnswer = (r: Row): BankAnswer => ({
  id: r.id, question: r.question, answer: r.answer, approved: r.approved,
  firstUsedAt: r.firstUsedAt?.toISOString() ?? null, createdAt: r.createdAt.toISOString(),
});

const escapeLike = (q: string) => q.replace(/[\\%_]/g, (c) => `\\${c}`);

// Search results page by relevance, so the cursor carries the score; float8 round-trips through JSON exactly.
const cursorSchema = z.object({ id: z.number().int(), score: z.number().optional() });
type Query = z.infer<typeof answersQuerySchema>;

async function list(db: Db, userId: number, { q, cursor: raw, limit }: Query): Promise<AnswersPage> {
  const cursor = decodeCursor(raw, cursorSchema);
  const mine = eq(userAnswers.userId, userId);
  if (!q) {
    const rows = await db.select(columns).from(userAnswers)
      .where(and(mine, cursor ? lt(userAnswers.id, cursor.id) : undefined))
      .orderBy(desc(userAnswers.id)).limit(limit + 1);
    return page(rows, limit, (r) => ({ id: r.id }));
  }
  const score = sql<number>`greatest(word_similarity(${q}, ${userAnswers.question}), word_similarity(${q}, ${userAnswers.answer}))::float8`;
  const like = `%${escapeLike(q)}%`;
  const hit = sql`(${score} >= ${minSimilarity} OR ${userAnswers.question} ILIKE ${like} OR ${userAnswers.answer} ILIKE ${like})`;
  const after = cursor?.score === undefined
    ? undefined
    : or(sql`${score} < ${cursor.score}::float8`, and(sql`${score} = ${cursor.score}::float8`, lt(userAnswers.id, cursor.id)));
  const rows = await db.select({ ...columns, score }).from(userAnswers)
    .where(and(mine, hit, after))
    .orderBy(desc(score), desc(userAnswers.id)).limit(limit + 1);
  return page(rows, limit, (r) => ({ id: r.id, score: r.score }));
}

function page<R extends Row>(rows: R[], limit: number, key: (r: R) => object): AnswersPage {
  const items = rows.slice(0, limit);
  const last = items.at(-1);
  return { items: items.map(toAnswer), nextCursor: rows.length > limit && last ? encodeCursor(key(last)) : null };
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

  api.get('/answers', async (req): Promise<AnswersPage> => list(db, req.userId, answersQuerySchema.parse(req.query)));

  api.post('/answers', async (req, reply): Promise<BankAnswer> => {
    const input = createAnswerSchema.parse(req.body);
    await assertQuestionFree(db, req.userId, input.question);
    const [row] = await db
      .insert(userAnswers)
      .values({ ...input, userId: req.userId, approved: true })
      .returning(columns);
    reply.status(201);
    return toAnswer(row!);
  });

  api.patch('/answers/:id', async (req): Promise<BankAnswer> => {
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
