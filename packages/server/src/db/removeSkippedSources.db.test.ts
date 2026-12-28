import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { resetDb } from '../core/testApp.js';
import { createDb } from './client.js';
import { companyRow } from './companies.js';
import { migrationsFolder } from './migrate.js';
import { companies, companyBoards, jobs, searchProfiles, sources, spExcSources } from './schema/index.js';
import { testDatabaseUrl } from './testDb.js';

const { db, pool } = createDb(testDatabaseUrl);
const statements = readFileSync(join(migrationsFolder, '0006_remove_skipped_sources.sql'), 'utf8').split('--> statement-breakpoint');
const runMigration = () => db.transaction(async (tx) => {
  for (const s of statements) await tx.execute(sql.raw(s));
});
const linkedIn = async () => db.select().from(sources).where(eq(sources.name, 'LinkedIn'));

describe('migration 0006: remove HiringCafe, LinkedIn and Indeed', () => {
  let ids = { source: 0, company: 0 };
  beforeEach(async () => {
    const userId = await resetDb(db);
    const [s] = await db.insert(sources).values({ name: 'LinkedIn', kind: 'board' }).returning();
    const [c] = await db.insert(companies).values(companyRow('Acme')).returning();
    const [p] = await db.insert(searchProfiles).values({ userId, name: 'P', salaryFloor: 1 }).returning();
    await db.insert(companyBoards).values({ companyId: c!.id, sourceId: s!.id, boardToken: 'acme' });
    await db.insert(spExcSources).values({ searchProfileId: p!.id, sourceId: s!.id });
    ids = { source: s!.id, company: c!.id };
  });
  afterAll(() => pool.end());

  it('removes the source and what points to it', async () => {
    await runMigration();
    expect(await linkedIn()).toEqual([]);
    expect(await db.select().from(companyBoards)).toEqual([]);
    expect(await db.select().from(spExcSources)).toEqual([]);
    expect(await db.select().from(sources).where(eq(sources.name, 'Remotive'))).toHaveLength(1);
  });

  it('stops, deleting nothing, when a job came from one of them', async () => {
    await db.insert(jobs).values({
      companyId: ids.company, sourceId: ids.source, externalId: 'li-1', url: 'https://x.example', title: 'SWE', titleKey: 'swe', raw: {},
    });
    // Drizzle wraps the Postgres error; the RAISE message is its cause.
    await expect(runMigration()).rejects.toMatchObject({ cause: { message: expect.stringMatching(/^1 jobs come from HiringCafe, LinkedIn or Indeed/) } });
    expect(await linkedIn()).toHaveLength(1);
    expect(await db.select().from(companyBoards)).toHaveLength(1);
  });
});
