import { describe, expect, it } from 'vitest';
import { annualize, parseSalaryText } from './salary.js';

describe('annualize', () => {
  it('converts each interval to a yearly amount', () => {
    expect(annualize({ min: 50, max: 60, currency: 'USD', interval: 'hour' })).toEqual({ min: 104000, max: 124800, currency: 'USD' });
    expect(annualize({ min: 12500, max: 12500, currency: 'USD', interval: 'month' })).toEqual({ min: 150000, max: 150000, currency: 'USD' });
    expect(annualize({ min: 400, max: null, currency: 'EUR', interval: 'day' })).toEqual({ min: 104000, max: null, currency: 'EUR' });
    expect(annualize({ min: 211400, max: 290600, currency: 'USD', interval: 'year' })).toEqual({ min: 211400, max: 290600, currency: 'USD' });
  });

  it('drops pay that is implausible or empty', () => {
    expect(annualize(null)).toBeNull();
    expect(annualize({ min: null, max: null, currency: 'USD', interval: 'year' })).toBeNull();
    expect(annualize({ min: 5, max: 9, currency: 'USD', interval: 'year' })).toBeNull();
    expect(annualize({ min: 200000, max: 100000, currency: 'USD', interval: 'year' })).toBeNull();
  });
});

describe('parseSalaryText (phrasings from recorded postings)', () => {
  it.each([
    ['United States Salary Range $168,000 — $285,600 USD How GitLab', { min: 168000, max: 285600, currency: 'USD' }],
    ['Germany Annual Base Pay Hiring Range €114.000 — €142.000 EUR Reasonable', { min: 114000, max: 142000, currency: 'EUR' }],
    ['Canada Annual Base Pay Hiring Range $83,000 — $98,000 CAD Reasonable', { min: 83000, max: 98000, currency: 'CAD' }],
    ['The On-Target Earnings range for this role is €63,000 to €73,000 gross per year', { min: 63000, max: 73000, currency: 'EUR' }],
    ['Target Base Salary £92K – £126K • Offers Equity', { min: 92000, max: 126000, currency: 'GBP' }],
    ['Mexico Monthly Pay Range $147,000 — $183,000 MXN Reasonable', { min: 1764000, max: 2196000, currency: 'MXN' }],
    ['Currency: USD Pay Rate: $4500 biweekly Equal Employment', { min: 117000, max: 117000, currency: 'USD' }],
    ['The salary range for this position is estimated to be $10,000/month.', { min: 120000, max: 120000, currency: 'USD' }],
    ['Pay: $55 - $70 per hour', { min: 114400, max: 145600, currency: 'USD' }],
  ])('%s', (text, expected) => {
    expect(parseSalaryText(text)).toEqual(expected);
  });

  it('ignores money that is not pay and ranges without a currency', () => {
    expect(parseSalaryText('close first orders worth at least $100,000 in annual contract value')).toBeNull();
    expect(parseSalaryText('3-5 years of experience, 2024-2025 roadmap')).toBeNull();
    expect(parseSalaryText('No salary here.')).toBeNull();
    expect(parseSalaryText('Fertility HRA (up to $10,000 per year)')).toBeNull();
    expect(parseSalaryText('Relocation support of $10,000 - $20,000 USD')).toBeNull();
  });
});
