import { describe, expect, it } from 'vitest';
import { detectLevel, employmentFromTitle, titleKey } from './title.js';

describe('titleKey', () => {
  it('reads the same for the same role written differently', () => {
    expect(titleKey('Sr. Software Engineer (Backend)')).toBe('senior software engineer');
    expect(titleKey('  Senior  Software Engineer ')).toBe('senior software engineer');
    expect(titleKey('Senior SWE')).toBe('senior software engineer');
  });

  it('keeps language names like C++ and C#', () => {
    expect(titleKey('C++ / C# Developer')).toBe('c++ c# developer');
  });
});

describe('detectLevel', () => {
  it.each([
    ['Applied Scientist Intern', 'intern'],
    ['VP of Engineering', 'executive'],
    ['Director of Engineering, Database Excellence', 'director'],
    ['Engineering Manager, Payments', 'manager'],
    ['Principal Engineer', 'principal'],
    ['Staff Software Engineer', 'staff'],
    ['Sr. Backend Engineer', 'senior'],
    ['Tech Lead, Platform', 'senior'],
    ['Software Engineer II', 'mid'],
    ['Software Engineer I', 'junior'],
    ['New Grad Software Engineer', 'junior'],
    ['Backend Software Engineer - Application Development', 'unknown'],
    ['Product Manager', 'unknown'],
    ['Account Executive', 'unknown'],
  ])('%s → %s', (title, level) => {
    expect(detectLevel(title)).toBe(level);
  });
});

describe('employmentFromTitle', () => {
  it('spots intern, contract and part-time titles', () => {
    expect(employmentFromTitle('Deployment Strategist, Internship')).toBe('intern');
    expect(employmentFromTitle('React Developer (Contract)')).toBe('contract');
    expect(employmentFromTitle('Contract React Developer')).toBe('contract');
    expect(employmentFromTitle('Part-Time Recruiter')).toBe('partTime');
    expect(employmentFromTitle('Software Engineer')).toBe('unknown');
  });
});
