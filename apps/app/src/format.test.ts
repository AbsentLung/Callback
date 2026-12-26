import type { Match } from '@callback/shared';
import { formatSalary, jobMeta, postedAgo } from './format';

const job: Match['job'] = {
  id: 1,
  title: 'Senior Backend Engineer',
  url: 'https://example.com/1',
  workSetup: 'hybrid',
  salaryMin: 190_000,
  salaryMax: 240_000,
  currency: 'USD',
  firstSeen: '2026-12-20T00:00:00Z',
  closedAt: null,
  company: { id: 1, name: 'Ramp' },
  locations: [{ id: 1, name: 'Manhattan', kind: 'borough', path: [], remote: false }],
};

it('formats salary ranges in thousands', () => {
  expect(formatSalary(190_000, 240_000)).toBe('$190-240K');
  expect(formatSalary(200_000, null)).toBe('$200K+');
  expect(formatSalary(null, null)).toBeNull();
});

it('builds the card meta line', () => {
  expect(jobMeta(job)).toBe('Manhattan · Hybrid · $190-240K');
  const remote: Match['job'] = {
    ...job,
    workSetup: 'remote',
    salaryMin: null,
    salaryMax: null,
    locations: [{ id: 1, name: 'US', kind: 'country', path: [], remote: true }],
  };
  expect(jobMeta(remote)).toBe('Remote (US) · No salary listed');
});

it('says how long ago a job was posted', () => {
  const now = Date.parse('2026-12-22T12:00:00Z');
  expect(postedAgo('2026-12-20T00:00:00Z', now)).toBe('posted 2d ago');
  expect(postedAgo('2026-12-22T08:00:00Z', now)).toBe('posted today');
});
