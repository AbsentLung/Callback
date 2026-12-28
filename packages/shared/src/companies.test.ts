import { describe, expect, it } from 'vitest';
import { companyNameKey } from './companies.js';

describe('companyNameKey', () => {
  it.each([
    ['Acme', 'acme'],
    ['Acme, Inc.', 'acme'],
    ['ACME Inc', 'acme'],
    ['Acme Co., Ltd.', 'acme'],
    ['Big Acme Corp', 'big acme'],
    ['AT&T', 'at and t'],
    ['  Zürich   Versicherung AG ', 'zürich versicherung'],
    ['Company', 'company'],
    ['Co', 'co'],
    ['!!!', '!!!'],
  ])('%s → %s', (name, key) => {
    expect(companyNameKey(name)).toBe(key);
  });
});
