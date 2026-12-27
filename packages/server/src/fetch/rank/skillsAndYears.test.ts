import { describe, expect, it } from 'vitest';
import { yearsOfExperience } from './experience.js';
import { createSkillMatcher, mentions } from './skills.js';

describe('skill matcher', () => {
  const skillsIn = createSkillMatcher(['TypeScript', 'Node.js', 'Go', 'AWS', 'React', 'React Native', 'C++']);

  it('finds skills as whole words, including names with symbols', () => {
    expect(skillsIn('We use typescript and Node.js on AWS, plus some C++.'))
      .toEqual(new Set(['typescript', 'node.js', 'aws', 'c++']));
  });

  it('matches short names only in their own case, and not inside other words', () => {
    expect(skillsIn('Our go-to-market team uses Reactive streams and aws-ish tools.')).toEqual(new Set());
    expect(skillsIn('Backend in Go.')).toEqual(new Set(['go']));
  });

  it('counts React when React Native is mentioned', () => {
    expect(skillsIn('React Native app')).toEqual(new Set(['react', 'react native']));
  });
});

describe('mentions (dealbreaker keywords)', () => {
  it('matches whole words, ignoring case', () => {
    expect(mentions('Active TS/SCI Clearance required', 'clearance')).toBe(true);
    expect(mentions('Experience with PHPUnit', 'PHP')).toBe(false);
    expect(mentions('anything', '  ')).toBe(false);
  });
});

describe('yearsOfExperience', () => {
  const now = new Date('2026-12-27');

  it('adds up jobs, counting overlaps once and an open job up to now', () => {
    const years = yearsOfExperience([
      { startDate: '2018-01-01', endDate: '2021-01-01' },
      { startDate: '2020-01-01', endDate: '2022-01-01' },
      { startDate: '2024-12-27', endDate: null },
    ], now);
    expect(years).toBeCloseTo(6, 1);
  });

  it('is null with no usable history', () => {
    expect(yearsOfExperience([], now)).toBeNull();
    expect(yearsOfExperience([{ startDate: 'not a date', endDate: null }], now)).toBeNull();
  });
});
