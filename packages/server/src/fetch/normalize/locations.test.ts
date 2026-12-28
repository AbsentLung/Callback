import { describe, expect, it } from 'vitest';
import { createLocationResolver } from './locations.js';
import { idOf, seededLocationRows } from './testing.js';

const rows = seededLocationRows();
const resolve = createLocationResolver(rows);
const at = (name: string, remote = false) => ({ locationId: idOf(rows, name), remote });

describe('location resolver (seeded tree)', () => {
  it.each([
    ['London, United Kingdom', at('London')],
    ['London, UK', at('London')],
    ['Paris, France', at('Paris')],
    ['New York, NY (HQ)', at('New York City')],
    ['New York', at('New York City')],
    ['NYC', at('New York City')],
    ['Brooklyn, New York', at('Brooklyn')],
    ['San Francisco, CA', at('San Francisco')],
    ['Greater London Area', at('London')],
    ['United States', at('United States')],
  ])('%s', (raw, expected) => {
    expect(resolve(raw)).toEqual(expected);
  });

  it('keeps the place and flags remote', () => {
    expect(resolve('Remote (US)')).toEqual(at('United States', true));
    expect(resolve('Remote, United States')).toEqual(at('United States', true));
    expect(resolve('Remote')).toEqual({ locationId: null, remote: true });
  });

  it('does not guess when any part is unknown or contradicts', () => {
    expect(resolve('Remote, Canada')).toEqual({ locationId: null, remote: true });
    expect(resolve('Paris, Texas')).toEqual({ locationId: null, remote: false });
    expect(resolve('Miami, FL')).toEqual({ locationId: null, remote: false });
    expect(resolve('London, France')).toEqual({ locationId: null, remote: false });
    expect(resolve('')).toEqual({ locationId: null, remote: false });
  });

  it('refuses to pick between two equally specific places with the same name', () => {
    const twin = createLocationResolver([
      { id: 1, name: 'Springfield', kind: 'city', parentId: null },
      { id: 2, name: 'Springfield', kind: 'city', parentId: null },
    ]);
    expect(twin('Springfield').locationId).toBeNull();
  });
});

describe('location resolver (cities sharing a name)', () => {
  const rows = [
    { id: 1, name: 'United States', kind: 'country' as const, parentId: null },
    { id: 2, name: 'Springfield', kind: 'city' as const, parentId: 1, population: 160_000 },
    { id: 3, name: 'Springfield', kind: 'city' as const, parentId: 1, population: 15_000 },
    { id: 4, name: 'Dover', kind: 'city' as const, parentId: 1, population: 39_000 },
    { id: 5, name: 'Dover', kind: 'city' as const, parentId: 1, population: null },
  ];
  const resolve = createLocationResolver(rows);

  it('picks the largest only at 10x the next, and never guesses without populations', () => {
    expect(resolve('Springfield').locationId).toBe(2);
    expect(resolve('Dover').locationId).toBeNull();
    expect(createLocationResolver(rows.map((r) => (r.id === 3 ? { ...r, population: 16_001 } : r)))('Springfield').locationId).toBeNull();
  });
});
