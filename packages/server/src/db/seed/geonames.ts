import { and, eq, inArray, isNull, sql } from 'drizzle-orm';
import type { Db } from '../client.js';
import { locationAncestors, locations } from '../schema/index.js';
import { ancestorRows, type LocationKind } from './locationTree.js';

// GeoNames dump files (download.geonames.org/export/dump, CC BY 4.0): countryInfo.txt,
// admin1CodesASCII.txt and cities15000.txt (places with 15,000+ people).
export type GeoNamesFiles = { countryInfo: string; admin1: string; cities: string };

// key: how children name this place as their parent (countries and states only).
type Place = { geonameId: number; name: string; kind: LocationKind; parentKey: string; key?: string; population: number | null };

const population = (s: string | undefined) => (Number(s) > 0 ? Number(s) : null);

const continentRegion: Record<string, string> = {
  NA: 'North America', SA: 'South America', EU: 'Europe', AS: 'Asia', AF: 'Africa', OC: 'Oceania', AN: 'Antarctica',
};
// Sections of a city (PPLX) have no parent-city column, so their parent can't be known; the rest are
// historical, abandoned or destroyed places.
const skippedCodes = new Set(['PPLX', 'PPLH', 'PPLQ', 'PPLW', 'PPLCH']);

const rows = (file: string) => file.split('\n').filter((l) => l && !l.startsWith('#')).map((l) => l.split('\t'));

// Parent keys: "region:Europe", "country:GB", "admin1:GB.ENG".
export function parseGeoNames(files: GeoNamesFiles): { countries: Place[]; states: Place[]; cities: Place[] } {
  const countryRows = rows(files.countryInfo).filter((c) => continentRegion[c[8]!] && Number(c[16]));
  const isos = new Set(countryRows.map((c) => c[0]!));
  const stateRows = rows(files.admin1).filter((a) => isos.has(a[0]!.split('.')[0]!) && Number(a[3]));
  const stateCodes = new Set(stateRows.map((a) => a[0]!));
  return {
    countries: countryRows.map((c) => ({
      geonameId: Number(c[16]), name: c[4]!, kind: 'country', parentKey: `region:${continentRegion[c[8]!]}`, key: `country:${c[0]}`,
      population: population(c[7]),
    })),
    states: stateRows.map((a) => ({
      geonameId: Number(a[3]), name: a[1]!, kind: 'state', parentKey: `country:${a[0]!.split('.')[0]}`, key: `admin1:${a[0]}`,
      population: null,
    })),
    cities: rows(files.cities)
      .filter((c) => !skippedCodes.has(c[7]!) && isos.has(c[8]!))
      .map((c) => {
        const admin1 = `${c[8]}.${c[10]}`;
        return {
          geonameId: Number(c[0]), name: c[1]!, kind: 'city', parentKey: stateCodes.has(admin1) ? `admin1:${admin1}` : `country:${c[8]}`,
          population: population(c[14]),
        };
      }),
  };
}

type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];
// Postgres caps one statement at 65,535 parameters; a location row uses 4, a closure row 3.
const chunk = 5000;

async function insertLevel(tx: Tx, places: Place[], idByKey: Map<string, number>): Promise<{ id: number; parentId: number }[]> {
  const fresh = places
    .map((p) => ({ name: p.name, kind: p.kind, geonameId: p.geonameId, population: p.population, parentId: idByKey.get(p.parentKey) }))
    .filter((p): p is typeof p & { parentId: number } => p.parentId !== undefined);
  const made: { id: number; parentId: number }[] = [];
  for (let i = 0; i < fresh.length; i += chunk) {
    // A geonameId already present (a hand-made row, or an earlier import) keeps its name and place
    // in the tree; only its population is refreshed.
    const rows = await tx.insert(locations).values(fresh.slice(i, i + chunk))
      .onConflictDoUpdate({ target: locations.geonameId, set: { population: sql`excluded."population"` } })
      // xmax = 0 only on a freshly inserted row.
      .returning({ id: locations.id, parentId: locations.parentId, inserted: sql<boolean>`(xmax = 0)` });
    made.push(...rows.filter((r) => r.inserted).map((r) => ({ id: r.id, parentId: r.parentId! })));
  }
  return made;
}

async function idsByGeonameId(tx: Tx, ids: number[]): Promise<Map<number, number>> {
  const map = new Map<number, number>();
  for (let i = 0; i < ids.length; i += chunk) {
    for (const r of await tx.select({ id: locations.id, g: locations.geonameId }).from(locations).where(inArray(locations.geonameId, ids.slice(i, i + chunk)))) {
      map.set(r.g!, r.id);
    }
  }
  return map;
}

export type GeoImportResult = { countries: number; states: number; cities: number };

// Adds GeoNames countries, states and cities under the seeded regions. Safe to rerun; run after seed().
export async function importGeoNames(db: Db, files: GeoNamesFiles): Promise<GeoImportResult> {
  const { countries, states, cities } = parseGeoNames(files);
  return db.transaction(async (tx) => {
    const regions = await tx.select({ id: locations.id, name: locations.name }).from(locations)
      .where(and(eq(locations.kind, 'region'), isNull(locations.parentId)));
    const idByKey = new Map(regions.map((r) => [`region:${r.name}`, r.id]));
    const made: { id: number; parentId: number }[] = [];
    const counts = { countries: 0, states: 0, cities: 0 };
    for (const [level, places] of [['countries', countries], ['states', states], ['cities', cities]] as const) {
      const added = await insertLevel(tx, places, idByKey);
      counts[level] = added.length;
      made.push(...added);
      if (level === 'cities') break;
      const byGeo = await idsByGeonameId(tx, places.map((p) => p.geonameId));
      for (const p of places) {
        const id = byGeo.get(p.geonameId);
        if (id !== undefined && p.key) idByKey.set(p.key, id);
      }
    }
    await addAncestors(tx, made);
    return counts;
  });
}

// Closure rows for new places: each one's chain of parents, nearest first.
async function addAncestors(tx: Tx, made: { id: number; parentId: number }[]) {
  const parentOf = new Map((await tx.select({ id: locations.id, parentId: locations.parentId }).from(locations)).map((r) => [r.id, r.parentId]));
  const closure = made.flatMap(({ id }) => {
    const chain: number[] = [];
    for (let p = parentOf.get(id) ?? null; p !== null; p = parentOf.get(p) ?? null) chain.push(p);
    return ancestorRows(id, chain);
  });
  for (let i = 0; i < closure.length; i += chunk) await tx.insert(locationAncestors).values(closure.slice(i, i + chunk)).onConflictDoNothing();
}
