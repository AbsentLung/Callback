import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { companyNameKey } from '@callback/shared';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { resetDb } from '../core/testApp.js';
import { createDb } from './client.js';
import { findOrCreateCompanies } from './companies.js';
import { migrationsFolder } from './migrate.js';
import { companies } from './schema/index.js';
import { testDatabaseUrl } from './testDb.js';

const { db, pool } = createDb(testDatabaseUrl);
const names = [
  'Acme', 'Acme, Inc.', 'Acme Co., Ltd.', 'Big Acme Corp', 'AT&T', '  Zürich   Versicherung AG ', 'Company', 'Co',
  '!!!', 'Société Générale SA', 'O\'Reilly Media', 'GitLab B.V.', 'Hello_World LLC', '株式会社メルカリ', 'Café-Ünïcode',
];

describe('company name keys', () => {
  beforeAll(() => resetDb(db));
  afterAll(() => pool.end());

  it('the migration backfill computes the same key as companyNameKey', async () => {
    const migration = readFileSync(join(migrationsFolder, '0005_source_kind_company_key.sql'), 'utf8');
    const expr = /\/\* nameKey:start \*\/(.+)\/\* nameKey:end \*\//.exec(migration)![1]!;
    const values = sql.join(names.map((n) => sql`(${n})`), sql`, `);
    const { rows } = await db.execute<{ name: string; key: string }>(
      sql`select "name", ${sql.raw(expr)} as key from (values ${values}) as v("name")`,
    );
    expect(rows.map((r) => r.key)).toEqual(names.map(companyNameKey));
  });

  it('finds an existing company under another spelling and creates the rest once', async () => {
    const [acme] = await db.insert(companies).values({ name: 'Acme', nameKey: 'acme' }).returning();
    const ids = await findOrCreateCompanies(db, ['Acme, Inc.', 'Zeta Labs', 'zeta labs llc']);
    expect(ids.get('acme')).toBe(acme!.id);
    expect(ids.size).toBe(2);
    expect((await db.select().from(companies)).map((c) => c.name).sort()).toEqual(['Acme', 'Zeta Labs']);
  });
});
