import { and, desc, eq, inArray, or, sql } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import { locationAncestors, locations, users } from '../../db/schema/index.js';

// Near = inside the home's metro (or city, if it has no metro); a state or country is too broad to say yes.
export async function nearHome(db: Db, userId: number, place: string): Promise<boolean> {
  const [area] = await db
    .select({ id: locationAncestors.ancestorId })
    .from(users)
    .innerJoin(locationAncestors, eq(locationAncestors.descendantId, users.homeLocationId))
    .innerJoin(locations, eq(locations.id, locationAncestors.ancestorId))
    .where(and(eq(users.id, userId), inArray(locations.kind, ['metro', 'city', 'borough', 'neighborhood'])))
    .orderBy(desc(locationAncestors.depth))
    .limit(1);
  if (!area) return false;
  // The question names the place in free text, so it's found by name once, then placed by the tree.
  const name = sql`trim(regexp_replace(lower(${locations.name}), '[^[:alnum:]]+', ' ', 'g'))`;
  const [hit] = await db
    .select({ id: locations.id })
    .from(locations)
    .innerJoin(locationAncestors, eq(locationAncestors.descendantId, locations.id))
    .where(and(
      eq(locationAncestors.ancestorId, area.id),
      // Fetch's rule: "New York" also means the city row "New York City".
      or(sql`${name} = ${place}`, and(eq(locations.kind, 'city'), sql`${name} = ${`${place} city`}`)),
    ))
    .limit(1);
  return hit !== undefined;
}
