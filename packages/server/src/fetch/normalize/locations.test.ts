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
