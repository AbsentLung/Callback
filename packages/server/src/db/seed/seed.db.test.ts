import { count, eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDb } from '../client.js';
import { locationAncestors, locations, sources, users } from '../schema/index.js';
import { testDatabaseUrl } from '../testDb.js';
import { seedUser } from './picklists.js';
import { seed } from './seed.js';

const { db, pool } = createDb(testDatabaseUrl);

async function ancestorNamesOf(name: string): Promise<string[]> {
  const [place] = await db.select().from(locations).where(eq(locations.name, name));
  if (!place) throw new Error(`no location ${name}`);
  const rows = await db
    .select({ name: locations.name, depth: locationAncestors.depth })
    .from(locationAncestors)
    .innerJoin(locations, eq(locations.id, locationAncestors.ancestorId))
    .where(eq(locationAncestors.descendantId, place.id))
    .orderBy(locationAncestors.depth);
  return rows.map((r) => r.name);
}

describe('seed', () => {
  beforeAll(async () => {
    // Other DB test files may leave users behind; the seed only creates one into an empty table.
    await db.execute(sql`truncate users cascade`);
    await seed(db);
  });
  afterAll(() => pool.end());

  it('creates the owner user', async () => {
    const rows = await db.select().from(users).where(eq(users.email, seedUser.email));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ plan: 'owner', defaultMode: 'A', companyCapMax: 3 });
  });

  it('puts Williamsburg under Brooklyn, NYC and the US', async () => {
    expect(await ancestorNamesOf('Williamsburg')).toEqual([
      'Williamsburg',
      'Brooklyn',
      'New York City',
      'New York City Area',
      'New York',
      'United States',
      'North America',
    ]);
  });

  it('finds every place under the US with one join', async () => {
    const [us] = await db.select().from(locations).where(eq(locations.name, 'United States'));
    const under = await db
      .select({ name: locations.name })
      .from(locationAncestors)
      .innerJoin(locations, eq(locations.id, locationAncestors.descendantId))
      .where(eq(locationAncestors.ancestorId, us!.id));
    const names = under.map((r) => r.name);
    expect(names).toContain('SoHo');
    expect(names).toContain('San Francisco');
    expect(names).not.toContain('Berlin');
  });

  it('does not add a user after the seeded one changes email', async () => {
    await db.update(users).set({ email: 'real@example.com' }).where(eq(users.email, seedUser.email));
    await seed(db);
    expect(await db.select().from(users).where(eq(users.email, seedUser.email))).toHaveLength(0);
    await db.update(users).set({ email: seedUser.email }).where(eq(users.email, 'real@example.com'));
  });

  it('can run again without adding rows', async () => {
    const before = await Promise.all([
      db.select({ n: count() }).from(locations),
      db.select({ n: count() }).from(locationAncestors),
      db.select({ n: count() }).from(sources),
      db.select({ n: count() }).from(users),
    ]);
    await seed(db);
    const after = await Promise.all([
      db.select({ n: count() }).from(locations),
      db.select({ n: count() }).from(locationAncestors),
      db.select({ n: count() }).from(sources),
      db.select({ n: count() }).from(users),
    ]);
    expect(after).toEqual(before);
  });
});
