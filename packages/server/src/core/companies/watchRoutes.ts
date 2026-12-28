import {
  type AddBoardRequest, addBoardRequestSchema, boardParamsSchema, boardSourceNames, type CompanyBoard,
  companyIdParamsSchema, idParamsSchema, type WatchedCompany, watchCompanyRequestSchema,
} from '@callback/shared';
import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import type { Db } from '../../db/client.js';
import { companies, companyBoards, sources, userWatchCompanies } from '../../db/schema/index.js';
import { HttpError, notFound } from '../errors.js';

async function boardsOf(db: Db, companyIds: number[]): Promise<Map<number, CompanyBoard[]>> {
  const byCompany = new Map<number, CompanyBoard[]>(companyIds.map((id) => [id, []]));
  if (companyIds.length === 0) return byCompany;
  const rows = await db
    .select({
      companyId: companyBoards.companyId, sourceId: companyBoards.sourceId, sourceName: sources.name,
      boardToken: companyBoards.boardToken,
    })
    .from(companyBoards)
    .innerJoin(sources, eq(sources.id, companyBoards.sourceId))
    .where(inArray(companyBoards.companyId, companyIds))
    .orderBy(asc(sources.name), asc(companyBoards.boardToken));
  for (const { companyId, ...board } of rows) byCompany.get(companyId)!.push(board);
  return byCompany;
}

async function watched(db: Db, userId: number, companyId?: number): Promise<WatchedCompany[]> {
  const rows = await db
    .select({ id: companies.id, name: companies.name })
    .from(userWatchCompanies)
    .innerJoin(companies, eq(companies.id, userWatchCompanies.companyId))
    .where(and(eq(userWatchCompanies.userId, userId), companyId ? eq(companies.id, companyId) : undefined))
    .orderBy(asc(companies.name));
  const boards = await boardsOf(db, rows.map((r) => r.id));
  return rows.map((r) => ({ ...r, boards: boards.get(r.id)! }));
}

// A new name becomes a company; an existing one (any case) is reused rather than duplicated.
async function companyByName(db: Db, name: string): Promise<number> {
  const [found] = await db.select({ id: companies.id }).from(companies).where(sql`lower(${companies.name}) = lower(${name})`);
  if (found) return found.id;
  const [made] = await db.insert(companies).values({ name }).onConflictDoNothing().returning({ id: companies.id });
  return made ? made.id : companyByName(db, name);
}

async function assertBoardSource(db: Db, sourceId: number): Promise<string> {
  const [source] = await db.select().from(sources).where(eq(sources.id, sourceId));
  if (!source) throw notFound('Source');
  if (!(boardSourceNames as readonly string[]).includes(source.name)) {
    throw new HttpError(400, `${source.name} has no company boards`);
  }
  return source.name;
}

async function addBoard(db: Db, companyId: number, body: AddBoardRequest): Promise<CompanyBoard> {
  const [company] = await db.select({ id: companies.id }).from(companies).where(eq(companies.id, companyId));
  if (!company) throw notFound('Company');
  const sourceName = await assertBoardSource(db, body.sourceId);
  // One board token per source belongs to one company (the table's primary key); a repeat is a 409.
  await db.insert(companyBoards).values({ companyId, sourceId: body.sourceId, boardToken: body.boardToken });
  return { sourceId: body.sourceId, sourceName, boardToken: body.boardToken };
}

export async function watchRoutes(api: FastifyInstance, { db }: { db: Db }): Promise<void> {
  api.get('/me/watched-companies', async (req) => watched(db, req.userId));

  api.post('/me/watched-companies', async (req, reply): Promise<WatchedCompany> => {
    const body = watchCompanyRequestSchema.parse(req.body);
    let companyId: number;
    if ('companyId' in body) {
      const [c] = await db.select({ id: companies.id }).from(companies).where(eq(companies.id, body.companyId));
      if (!c) throw notFound('Company');
      companyId = c.id;
    } else {
      companyId = await companyByName(db, body.name);
    }
    await db.insert(userWatchCompanies).values({ userId: req.userId, companyId });
    reply.status(201);
    return (await watched(db, req.userId, companyId))[0]!;
  });

  api.delete('/me/watched-companies/:companyId', async (req, reply) => {
    const { companyId } = companyIdParamsSchema.parse(req.params);
    const gone = await db.delete(userWatchCompanies)
      .where(and(eq(userWatchCompanies.userId, req.userId), eq(userWatchCompanies.companyId, companyId)))
      .returning();
    if (gone.length === 0) throw notFound('Watched company');
    return reply.status(204).send();
  });

  api.post('/companies/:id/boards', async (req, reply): Promise<CompanyBoard> => {
    const { id } = idParamsSchema.parse(req.params);
    const board = await addBoard(db, id, addBoardRequestSchema.parse(req.body));
    reply.status(201);
    return board;
  });

  api.delete('/companies/:id/boards/:sourceId/:boardToken', async (req, reply) => {
    const { id, sourceId, boardToken } = boardParamsSchema.parse(req.params);
    const gone = await db.delete(companyBoards)
      .where(and(
        eq(companyBoards.companyId, id), eq(companyBoards.sourceId, sourceId), eq(companyBoards.boardToken, boardToken),
      ))
      .returning();
    if (gone.length === 0) throw notFound('Board');
    return reply.status(204).send();
  });
}
