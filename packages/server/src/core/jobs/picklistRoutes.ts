import { type Location, searchQuerySchema } from '@callback/shared';
import { and, asc, eq, gt, ilike, inArray, sql, type SQL } from 'drizzle-orm';
import type { AnyPgColumn } from 'drizzle-orm/pg-core';
import type { FastifyInstance } from 'fastify';
import type { Db } from '../../db/client.js';
import {
  companies, companySizes, locationAncestors, locations, markets, skills, sources,
} from '../../db/schema/index.js';

const searchLimit = 25;

// The user's text is matched literally, so % and _ aren't wildcards.
const escapeLike = (q: string) => q.replace(/[\\%_]/g, (c) => `\\${c}`);

function nameSearch(column: AnyPgColumn, q: string | undefined): { where?: SQL; orderBy: SQL[] } {
  if (!q) return { orderBy: [asc(column)] };
  const text = escapeLike(q);
  // Names starting with the text come first, then shorter names.
  return {
    where: ilike(column, `%${text}%`),
    orderBy: [sql`${column} NOT ILIKE ${`${text}%`}`, sql`length(${column})`, asc(column)],
  };
}

export async function ancestorPaths(db: Db, ids: number[]): Promise<Map<number, string[]>> {
  const paths = new Map<number, string[]>(ids.map((id) => [id, []]));
  if (ids.length === 0) return paths;
  const rows = await db
    .select({ descendantId: locationAncestors.descendantId, name: locations.name })
    .from(locationAncestors)
    .innerJoin(locations, eq(locations.id, locationAncestors.ancestorId))
    .where(and(inArray(locationAncestors.descendantId, ids), gt(locationAncestors.depth, 0)))
    .orderBy(asc(locationAncestors.depth));
  for (const row of rows) paths.get(row.descendantId)!.push(row.name);
  return paths;
}

// One location as GET /locations returns it, or null if it's gone.
export async function locationView(db: Db, id: number): Promise<Location | null> {
  const [place] = await db.select({ id: locations.id, name: locations.name, kind: locations.kind })
    .from(locations).where(eq(locations.id, id));
  if (!place) return null;
  return { ...place, path: (await ancestorPaths(db, [id])).get(id)! };
}

export async function picklistRoutes(api: FastifyInstance, { db }: { db: Db }): Promise<void> {
  api.get('/skills', async (req) => {
    const { q } = searchQuerySchema.parse(req.query);
    const s = nameSearch(skills.name, q);
    return db.select().from(skills).where(s.where).orderBy(...s.orderBy).limit(searchLimit);
  });

  api.get('/companies', async (req) => {
    const { q } = searchQuerySchema.parse(req.query);
    const s = nameSearch(companies.name, q);
    return db
      .select({ id: companies.id, name: companies.name, companySizeId: companies.companySizeId })
      .from(companies)
      .where(s.where)
      .orderBy(...s.orderBy)
      .limit(searchLimit);
  });

  api.get('/locations', async (req): Promise<Location[]> => {
    const { q } = searchQuerySchema.parse(req.query);
    const s = nameSearch(locations.name, q);
    const rows = await db
      .select({ id: locations.id, name: locations.name, kind: locations.kind })
      .from(locations)
      .where(s.where)
      .orderBy(...s.orderBy, asc(locations.id))
      .limit(searchLimit);
    const paths = await ancestorPaths(db, rows.map((r) => r.id));
    return rows.map((r) => ({ ...r, path: paths.get(r.id)! }));
  });

  api.get('/markets', async () => db.select().from(markets).orderBy(asc(markets.name)));
  api.get('/sources', async () => db.select().from(sources).orderBy(asc(sources.name)));
  api.get('/company-sizes', async () =>
    db.select().from(companySizes).orderBy(asc(companySizes.minEmployees)),
  );
}
