import type { Location } from '@callback/shared';

// A small slice of Core's picklists, enough for the search profile screens.
export const us: Location = { id: 1, name: 'United States', kind: 'country', path: [] };
export const nyc: Location = { id: 11, name: 'New York City', kind: 'city', path: ['New York', 'United States'] };
export const manhattan: Location = { id: 10, name: 'Manhattan', kind: 'borough', path: ['New York City', 'New York', 'United States'] };
export const brooklyn: Location = { id: 12, name: 'Brooklyn', kind: 'borough', path: ['New York City', 'New York', 'United States'] };
export const williamsburg: Location = { id: 13, name: 'Williamsburg', kind: 'neighborhood', path: ['Brooklyn', 'New York City', 'New York', 'United States'] };
const sf: Location = { id: 20, name: 'San Francisco', kind: 'city', path: ['California', 'United States'] };
const london: Location = { id: 30, name: 'London', kind: 'city', path: ['England', 'United Kingdom'] };

export const picklists = {
  locations: [us, nyc, manhattan, brooklyn, williamsburg, sf, london],
  markets: [
    { id: 1, name: 'Crypto' },
    { id: 2, name: 'Gambling' },
    { id: 3, name: 'Fintech' },
    { id: 4, name: 'Adtech' },
  ],
  companySizes: [
    { id: 1, label: 'Startup (1-50)', minEmployees: 1, maxEmployees: 50 },
    { id: 2, label: 'Mid-size (51-1,000)', minEmployees: 51, maxEmployees: 1000 },
    { id: 3, label: 'Enterprise (1,001+)', minEmployees: 1001, maxEmployees: null },
  ],
  sources: [
    { id: 1, name: 'Ashby' },
    { id: 2, name: 'Greenhouse' },
    { id: 3, name: 'Lever' },
  ],
  companies: [
    { id: 1, name: 'Meta', companySizeId: 3 },
    { id: 2, name: 'Ramp', companySizeId: 2 },
    { id: 3, name: 'Hex', companySizeId: 1 },
  ],
  skills: [
    { id: 1, name: 'PHP' },
    { id: 2, name: 'TypeScript' },
    { id: 3, name: 'Postgres' },
  ],
};
