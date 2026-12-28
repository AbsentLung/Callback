import { readFileSync } from 'node:fs';
import { and, count, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { resetDb } from '../../core/testApp.js';
import { loadLocationResolver } from '../../fetch/run/fetchCompany.js';
import { createDb } from '../client.js';
import { locationAncestors, locations } from '../schema/index.js';
import { testDatabaseUrl } from '../testDb.js';
import { importGeoNames } from './geonames.js';

const { db, pool } = createDb(testDatabaseUrl);
// Real lines from the GeoNames dump (CC BY 4.0).
const fixture = (name: string) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');
const files = { countryInfo: fixture('countryInfo.txt'), admin1: fixture('admin1.txt'), cities: fixture('cities.txt') };

const byGeo = async (geonameId: number) => (await db.select().from(locations).where(eq(locations.geonameId, geonameId)))[0];
const ancestorNames = async (id: number) =>
  (await db.select({ name: locations.name, depth: locationAncestors.depth }).from(locationAncestors)
    .innerJoin(locations, eq(locations.id, locationAncestors.ancestorId))
    .where(eq(locationAncestors.descendantId, id)).orderBy(locationAncestors.depth)).map((r) => r.name);

describe('importGeoNames', () => {
  let brooklynBefore = 0;
  beforeAll(async () => {
    await resetDb(db);
    brooklynBefore = (await db.select().from(locations).where(eq(locations.name, 'Brooklyn')))[0]!.id;
  });
  afterAll(() => pool.end());

  it('adds only places the hand-made tree does not already have', async () => {
    // Canada, the Philippines; England, Ontario, Berlin state, Île-de-France, Central Luzon, Oregon,
    // Maine; London (Ontario), Toronto, Albany, San Francisco (PH), Portland (OR), Portland (ME).
    expect(await importGeoNames(db, files)).toEqual({ countries: 2, states: 7, cities: 6 });
    // Hand-made rows tied to GeoNames get its population too.
    expect((await byGeo(5391959))?.population).toBe(827526);
  });

  it('keeps the hand-made New York tree, tied to GeoNames ids', async () => {
    expect((await byGeo(5110302))?.id).toBe(brooklynBefore);
    expect(await ancestorNames((await byGeo(5110266))!.id)).toEqual([
      'The Bronx', 'New York City', 'New York City Area', 'New York', 'United States', 'North America',
    ]);
    // A section with no hand-made row has no known parent, so it isn't loaded.
    expect(await byGeo(2633866)).toBeUndefined();
  });

  it('places new cities under their state, country and region', async () => {
    expect(await ancestorNames((await byGeo(5106834))!.id)).toEqual(['Albany', 'New York', 'United States', 'North America']);
    expect(await ancestorNames((await byGeo(6167865))!.id)).toEqual(['Toronto', 'Ontario', 'Canada', 'North America']);
  });

  it('can run again without adding rows', async () => {
    const before = (await db.select({ n: count() }).from(locations))[0]!.n;
    expect(await importGeoNames(db, files)).toEqual({ countries: 0, states: 0, cities: 0 });
    expect((await db.select({ n: count() }).from(locations))[0]!.n).toBe(before);
  });

  it('reads a bare city name as the one with 10x the population of the next, else leaves it unresolved', async () => {
    const resolve = await loadLocationResolver(db);
    const london = (await db.select().from(locations).where(and(eq(locations.name, 'London'), eq(locations.geonameId, 2643743))))[0]!;
    const sf = (await byGeo(5391959))!.id;
    // London, England (9.0M) vs Ontario (422k); San Francisco, CA (828k) vs the Philippines (80k).
    expect(resolve('London').locationId).toBe(london.id);
    expect(resolve('San Francisco').locationId).toBe(sf);
    expect(resolve('SF').locationId).toBe(sf);
    // Portland, OR (653k) is only 9.8x Portland, ME (67k).
    expect(resolve('Portland').locationId).toBeNull();
    expect(resolve('Portland, OR').locationId).toBe((await byGeo(5746545))!.id);
    expect(resolve('Portland, ME').locationId).toBe((await byGeo(4975802))!.id);
    expect(resolve('London, UK').locationId).toBe(london.id);
    expect(resolve('London, Ontario').locationId).toBe((await byGeo(6058560))!.id);
    expect(resolve('Albany, NY').locationId).toBe((await byGeo(5106834))!.id);
    expect(resolve('Toronto').locationId).toBe((await byGeo(6167865))!.id);
  });
});
