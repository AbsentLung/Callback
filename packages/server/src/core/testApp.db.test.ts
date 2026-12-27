import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '../db/client.js';
import { skills, userWorkHistory } from '../db/schema/index.js';
import { createTestApp, resetDb, type TestApp } from './testApp.js';

describe('test app', () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(() => t.close());

  it('wipes user rows and added skills, then reseeds the same user id', async () => {
    await t.db.insert(skills).values({ name: 'Test-only skill' });
    await t.db
      .insert(userWorkHistory)
      .values({ userId: t.userId, company: 'Acme', title: 'Dev', startDate: '2020-01-01' });

    expect(await resetDb(t.db)).toBe(t.userId);
    expect(await t.db.select().from(userWorkHistory)).toEqual([]);
    expect(await t.db.select().from(skills).where(eq(skills.name, 'Test-only skill'))).toEqual([]);
    expect((await t.db.select().from(skills)).length).toBeGreaterThan(0);
  });

  it('refuses to wipe a database whose name does not end in _test', async () => {
    const devLike = { execute: async () => ({ rows: [{ name: 'callback' }] }) } as unknown as Db;
    await expect(resetDb(devLike)).rejects.toThrow(/Refusing/);
  });
});
