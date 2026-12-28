import {
  idParamsSchema, type MatchesPage, matchesQuerySchema, patchMatchSchema,
} from '@callback/shared';
import { and, count, desc, eq, inArray, ne, or, sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Db } from '../../db/client.js';
import { jobs, matches, searchProfiles } from '../../db/schema/index.js';
import { decodeCursor, encodeCursor } from '../cursor.js';
import { HttpError } from '../errors.js';
import { ownProfile } from '../searchProfiles/detail.js';
import { matchesWithJob, ownMatch, toMatches } from './matchQueries.js';

// Q24: a job with a listed salary ranks above any without one, then by score.
const hasSalary = sql<boolean>`(${jobs.salaryMin} IS NOT NULL OR ${jobs.salaryMax} IS NOT NULL)`;
const cursorSchema = z.object({ salary: z.boolean(), score: z.number(), id: z.number().int() });

// score is real; cast the cursor value to real too, or float rounding skips or repeats rows.
function after(c: z.infer<typeof cursorSchema>) {
  const score = sql`${c.score}::real`;
  const tail = or(
    sql`${matches.score} < ${score}`,
    and(sql`${matches.score} = ${score}`, sql`${matches.id} < ${c.id}`),
  );
  return c.salary ? or(sql`NOT ${hasSalary}`, and(hasSalary, tail)) : and(sql`NOT ${hasSalary}`, tail);
}

async function stateCounts(db: Db, profileId: number): Promise<MatchesPage['counts']> {
  const rows = await db
    .select({ state: matches.state, n: count() })
    .from(matches)
    .where(eq(matches.searchProfileId, profileId))
    .groupBy(matches.state);
  const counts: MatchesPage['counts'] = { new: 0, saved: 0, skipped: 0, applied: 0 };
  for (const r of rows) counts[r.state] = r.n;
  return counts;
}

export async function matchRoutes(api: FastifyInstance, { db }: { db: Db }): Promise<void> {
  api.get('/search-profiles/:id/matches', async (req): Promise<MatchesPage> => {
    const profile = await ownProfile(db, req.userId, idParamsSchema.parse(req.params).id);
    const q = matchesQuerySchema.parse(req.query);
    const cursor = decodeCursor(q.cursor, cursorSchema);
    const rows = await matchesWithJob(db)
      .where(and(
        eq(matches.searchProfileId, profile.id),
        q.state ? eq(matches.state, q.state) : undefined,
        cursor ? after(cursor) : undefined,
      ))
      .orderBy(desc(hasSalary), desc(matches.score), desc(matches.id))
      .limit(q.limit + 1);
    const page = rows.slice(0, q.limit);
    const last = page.at(-1);
    const nextCursor = rows.length > q.limit && last
      ? encodeCursor({ salary: last.salaryMin !== null || last.salaryMax !== null, score: last.score, id: last.id })
      : null;
    const items = (await toMatches(db, page)).map(({ job: { summary: _summary, ...job }, ...m }) => ({ ...m, job }));
    return { items, nextCursor, counts: await stateCounts(db, profile.id) };
  });

  api.get('/matches/:id', async (req) => {
    const row = await ownMatch(db, req.userId, idParamsSchema.parse(req.params).id);
    return (await toMatches(db, [row]))[0]!;
  });

  api.patch('/matches/:id', async (req) => {
    const { id } = idParamsSchema.parse(req.params);
    const patch = patchMatchSchema.parse(req.body);
    const current = await ownMatch(db, req.userId, id);
    if (patch.state && current.state === 'applied') {
      throw new HttpError(409, 'You already applied to this job');
    }
    await db.update(matches).set(patch).where(eq(matches.id, id));
    return (await toMatches(db, [await ownMatch(db, req.userId, id)]))[0]!;
  });

  // Jobs are deduped, so one jobId covers every profile; applied matches keep their state.
  api.post('/matches/:id/not-interested', async (req, reply) => {
    const { jobId } = await ownMatch(db, req.userId, idParamsSchema.parse(req.params).id);
    const own = db
      .select({ id: searchProfiles.id })
      .from(searchProfiles)
      .where(eq(searchProfiles.userId, req.userId));
    await db
      .update(matches)
      .set({ state: 'skipped' })
      .where(and(eq(matches.jobId, jobId), inArray(matches.searchProfileId, own), ne(matches.state, 'applied')));
    return reply.status(204).send();
  });
}
