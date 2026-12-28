import { and, eq, isNull } from 'drizzle-orm';
import type { Db } from '../client.js';
import {
  companySizes,
  locationAncestors,
  locations,
  markets,
  skills,
  sources,
  users,
} from '../schema/index.js';
import { ancestorRows, locationTree, type LocationNode } from './locationTree.js';
import { companySizeRows, marketNames, seedUser, skillNames, sourceRows } from './picklists.js';

type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

const byName = (names: string[]) => names.map((name) => ({ name }));

async function findOrCreateLocation(tx: Tx, node: LocationNode, parentId: number | null) {
  const parentMatch = parentId === null ? isNull(locations.parentId) : eq(locations.parentId, parentId);
  const [existing] = await tx
    .select({ id: locations.id })
    .from(locations)
    .where(and(eq(locations.name, node.name), parentMatch));
  if (existing) {
    // Rows seeded before geonameId existed get it now.
    if (node.geonameId) await tx.update(locations).set({ geonameId: node.geonameId }).where(and(eq(locations.id, existing.id), isNull(locations.geonameId)));
    return existing.id;
  }
  const [created] = await tx
    .insert(locations)
    .values({ name: node.name, kind: node.kind, parentId, geonameId: node.geonameId ?? null })
    .returning({ id: locations.id });
  if (!created) throw new Error(`failed to insert location ${node.name}`);
  return created.id;
}

async function seedLocations(tx: Tx, nodes: LocationNode[], ancestors: number[]) {
  for (const node of nodes) {
    const id = await findOrCreateLocation(tx, node, ancestors[0] ?? null);
    await tx.insert(locationAncestors).values(ancestorRows(id, ancestors)).onConflictDoNothing();
    await seedLocations(tx, node.children ?? [], [id, ...ancestors]);
  }
}

// Safe to run repeatedly: every insert skips rows that already exist.
export async function seed(db: Db): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.insert(sources).values([...sourceRows]).onConflictDoNothing();
    await tx.insert(markets).values(byName(marketNames)).onConflictDoNothing();
    await tx.insert(skills).values(byName(skillNames)).onConflictDoNothing();
    await tx.insert(companySizes).values(companySizeRows).onConflictDoNothing();
    await seedLocations(tx, locationTree, []);
    // Skip once any user exists: after Joey edits his email, a rerun must not add a second user.
    const [anyUser] = await tx.select({ id: users.id }).from(users).limit(1);
    if (!anyUser) await tx.insert(users).values(seedUser);
  });
}
