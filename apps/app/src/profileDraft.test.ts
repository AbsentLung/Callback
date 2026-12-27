import type { SearchProfileView } from '@callback/shared';
import { draftProblem, parseMoney, toPutBody } from './profileDraft';

const draft: Omit<SearchProfileView, 'id'> = {
  name: 'Senior SWE', salaryFloor: 180_000, salaryCeiling: null,
  remoteOk: true, hybridOk: true, onsiteOk: false, fullTimeOk: true, partTimeOk: false, contractOk: false, internOk: false,
  jobTitles: ['Staff Backend Engineer'],
  locations: [{ id: 10, name: 'Manhattan', kind: 'borough', path: ['New York City'] }],
  exclusions: {
    keywords: ['PHP'],
    companies: [{ id: 1, name: 'Meta' }],
    skills: [],
    markets: [{ id: 1, name: 'Crypto' }, { id: 2, name: 'Gambling' }],
    companySizes: [{ id: 3, name: 'Enterprise (1,001+)' }],
    sources: [],
  },
};

it('turns the named view into the ids the save takes', () => {
  expect(toPutBody(draft)).toEqual({
    name: 'Senior SWE', salaryFloor: 180_000, salaryCeiling: null,
    remoteOk: true, hybridOk: true, onsiteOk: false, fullTimeOk: true, partTimeOk: false, contractOk: false, internOk: false,
    jobTitles: ['Staff Backend Engineer'],
    locationIds: [10],
    exclusions: { keywords: ['PHP'], companyIds: [1], skillIds: [], marketIds: [1, 2], companySizeIds: [3], sourceIds: [] },
  });
});

it('needs a name and a ceiling at or above the floor', () => {
  expect(draftProblem(draft)).toBeNull();
  expect(draftProblem({ ...draft, name: '  ' })).toBe('Give the profile a name.');
  expect(draftProblem({ ...draft, salaryCeiling: 150_000 })).toBe('The ceiling is below the floor.');
});

it('reads typed money', () => {
  expect(parseMoney('$180,000')).toBe(180_000);
  expect(parseMoney('')).toBeNull();
});
