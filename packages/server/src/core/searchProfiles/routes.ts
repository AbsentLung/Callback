import {
  createSearchProfileSchema, exclusionsSchema, idParamsSchema, parseExclusionsSchema,
  patchSearchProfileSchema, putJobTitlesSchema, putLocationsSchema,
} from '@callback/shared';
import { and, eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import type { Db } from '../../db/client.js';
import { applications, matches, searchProfiles } from '../../db/schema/index.js';
import type { LlmProvider } from '../../llm/llm.js';
import type { JobQueue } from '../../queue/jobQueue.js';
import { HttpError } from '../errors.js';
import { listProfiles, loadDetail, ownProfile } from './detail.js';
import { parseExclusions } from './exclusionsParse.js';
import { replaceExclusions, replaceJobTitles, replaceLocations } from './replace.js';

type Deps = { db: Db; queue: JobQueue; llm: LlmProvider };

async function hasApplications(db: Db, profileId: number): Promise<boolean> {
  const [row] = await db
    .select({ id: applications.id })
    .from(applications)
    .innerJoin(matches, eq(matches.id, applications.matchId))
    .where(eq(matches.searchProfileId, profileId))
    .limit(1);
  return row !== undefined;
}

export async function searchProfileRoutes(api: FastifyInstance, { db, queue, llm }: Deps) {
  // Fetch owns ranking; Core only asks it to re-rank after an edit.
  const saved = async (userId: number, id: number) => {
    await queue.send('rescore', { searchProfileId: id });
    return loadDetail(db, await ownProfile(db, userId, id));
  };
  const own = (req: { userId: number; params: unknown }) =>
    ownProfile(db, req.userId, idParamsSchema.parse(req.params).id);

  api.get('/search-profiles', async (req) => listProfiles(db, req.userId));

  // A new profile has nothing to rescore, so fetch for it straight away.
  api.post('/search-profiles', async (req, reply) => {
    const input = createSearchProfileSchema.parse(req.body);
    const [row] = await db
      .insert(searchProfiles)
      .values({ ...input, userId: req.userId })
      .returning({ id: searchProfiles.id });
    await queue.send('fetch', { searchProfileId: row!.id });
    reply.status(201);
    return loadDetail(db, await ownProfile(db, req.userId, row!.id));
  });

  api.get('/search-profiles/:id', async (req) => loadDetail(db, await own(req)));

  api.patch('/search-profiles/:id', async (req) => {
    const { id } = await own(req);
    const patch = patchSearchProfileSchema.parse(req.body);
    await db
      .update(searchProfiles)
      .set(patch)
      .where(and(eq(searchProfiles.id, id), eq(searchProfiles.userId, req.userId)));
    return saved(req.userId, id);
  });

  // Applications are history and keep their match, so a profile that has them can't go.
  api.delete('/search-profiles/:id', async (req, reply) => {
    const { id } = await own(req);
    if (await hasApplications(db, id)) {
      throw new HttpError(409, 'This search profile has applications and can’t be deleted');
    }
    await db.delete(searchProfiles).where(eq(searchProfiles.id, id));
    return reply.status(204).send();
  });

  api.put('/search-profiles/:id/job-titles', async (req) => {
    const { id } = await own(req);
    await replaceJobTitles(db, id, putJobTitlesSchema.parse(req.body).titles);
    return saved(req.userId, id);
  });

  api.put('/search-profiles/:id/locations', async (req) => {
    const { id } = await own(req);
    await replaceLocations(db, id, putLocationsSchema.parse(req.body).locationIds);
    return saved(req.userId, id);
  });

  api.put('/search-profiles/:id/exclusions', async (req) => {
    const { id } = await own(req);
    await replaceExclusions(db, id, exclusionsSchema.parse(req.body));
    return saved(req.userId, id);
  });

  // Proposals only: the client merges them with the current lists and saves with PUT.
  api.post('/search-profiles/:id/exclusions/parse', async (req) => {
    await own(req);
    const { text } = parseExclusionsSchema.parse(req.body);
    return parseExclusions(db, llm, text);
  });

  api.post('/search-profiles/:id/refresh', async (req, reply) => {
    const { id } = await own(req);
    await queue.send('fetch', { searchProfileId: id });
    return reply.status(202).send();
  });
}
