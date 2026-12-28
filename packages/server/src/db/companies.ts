import { companyNameKey } from '@callback/shared';
import { inArray } from 'drizzle-orm';
import type { Db } from './client.js';
import { companies } from './schema/index.js';

type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

// Every insert into companies goes through this, so nameKey always matches the shared rule.
export const companyRow = (name: string) => ({ name: name.trim(), nameKey: companyNameKey(name) });

// Company ids by nameKey for these names, creating the ones not seen before.
export async function findOrCreateCompanies(db: Db | Tx, names: string[]): Promise<Map<string, number>> {
  // The first spelling seen becomes the company's name.
  const byKey = new Map<string, ReturnType<typeof companyRow>>();
  for (const r of names.map(companyRow)) if (!byKey.has(r.nameKey)) byKey.set(r.nameKey, r);
  const rows = [...byKey.values()];
  if (rows.length === 0) return new Map();
  await db.insert(companies).values(rows).onConflictDoNothing();
  const found = await db
    .select({ id: companies.id, nameKey: companies.nameKey })
    .from(companies)
    .where(inArray(companies.nameKey, rows.map((r) => r.nameKey)));
  return new Map(found.map((f) => [f.nameKey, f.id]));
}
