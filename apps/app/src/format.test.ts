import type { Match } from '@callback/shared';
import { formatDay, formatDayTime, formatSalary, jobMeta, placeAndSalary, postedAgo } from './format';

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

it('formats application dates in the viewer\'s time zone', () => {
  const iso = '2026-12-22T14:14:00Z';
  const local = new Date(iso);
  expect(formatDay(iso)).toBe(local.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }));
  expect(formatDayTime(iso)).toMatch(/^[A-Z][a-z]{2} \d{1,2}, \d{1,2}:\d{2} (AM|PM)$/);
});

it('shows place and salary, with fallbacks', () => {
  expect(placeAndSalary('Manhattan', 190_000, 240_000)).toBe('Manhattan · $190-240K');
  expect(placeAndSalary(null, null, null)).toBe('Location not listed · No salary listed');
});
