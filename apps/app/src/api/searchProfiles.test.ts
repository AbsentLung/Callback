import { locationSchema, searchProfileListItemSchema, searchProfileViewSchema } from '@callback/shared';
import { z } from 'zod';
import { profileSummary } from '../format';
import { api } from './client';

// The mock follows the contract: list items with places, a named view, and a save that takes ids.
it('lists profiles with their places', async () => {
  const list = await api('/search-profiles', z.array(searchProfileListItemSchema));
  expect(list.map(profileSummary)).toEqual([
    '$180K+ · Manhattan, Williamsburg, United States',
    '$210K+ · United States',
  ]);
});

it('saves a whole profile with ids and returns it with names', async () => {
  const view = await api('/search-profiles/1', searchProfileViewSchema);
  const saved = await api('/search-profiles/1', searchProfileViewSchema, {
    method: 'PUT',
    body: JSON.stringify({
      name: view.name, salaryFloor: 190_000, salaryCeiling: null,
      remoteOk: true, hybridOk: false, onsiteOk: false, fullTimeOk: true, partTimeOk: false, contractOk: false, internOk: false,
      jobTitles: ['Staff Engineer'],
      locationIds: [12],
      exclusions: { keywords: ['PHP'], companyIds: [1], skillIds: [2], marketIds: [2], companySizeIds: [3], sourceIds: [] },
    }),
  });
  expect(saved.locations.map((l) => l.name)).toEqual(['Brooklyn']);
  expect(saved.exclusions).toEqual({
    keywords: ['PHP'],
    companies: [{ id: 1, name: 'Meta' }],
    skills: [{ id: 2, name: 'TypeScript' }],
    markets: [{ id: 2, name: 'Gambling' }],
    companySizes: [{ id: 3, name: 'Enterprise (1,001+)' }],
    sources: [],
  });
});

it('rejects a save missing the exclusions', async () => {
  await expect(
    api('/search-profiles/1', searchProfileViewSchema, { method: 'PUT', body: JSON.stringify({ name: 'x', jobTitles: [], locationIds: [] }) }),
  ).rejects.toThrow('Invalid request');
});

it('searches places by name', async () => {
  const places = await api('/locations?q=brook', z.array(locationSchema));
  expect(places.map((p) => p.name)).toEqual(['Brooklyn']);
});
