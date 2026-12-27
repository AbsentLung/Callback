import { describe, expect, it } from 'vitest';
import { decodeEntities, htmlToText } from './text.js';
import { minYears } from './years.js';

describe('htmlToText', () => {
  it('turns blocks into lines and drops tags, scripts and extra spaces', () => {
    const html = '<h1>About</h1><p>We  build&nbsp;tools.</p><script>x()</script><ul><li>Go</li><li>SQL</li></ul>';
    expect(htmlToText(html)).toBe('About\nWe build tools.\nGo\nSQL');
  });

  it('decodes named and numeric entities', () => {
    expect(decodeEntities('What you&#39;ll bring &mdash; R&amp;D &#x2019;')).toBe('What you\'ll bring — R&D ’');
    expect(decodeEntities('&bogus; stays')).toBe('&bogus; stays');
  });
});

describe('minYears (phrasings from recorded postings)', () => {
  it.each([
    ['5+ years of experience in B2B SaaS sales', 5],
    ['3-5 years of professional experience in GTM analytics', 3],
    ['Over 3 years of experience guiding backend product engineering', 3],
    ['At least 4 years experience with Go', 4],
    ['7+ years in a hands-on engineering role, plus 2 years of management experience', 2],
    ['3+ years of SQL experience. 6+ years of relevant work experience.', 6],
  ])('%s → %i', (text, years) => {
    expect(minYears(text)).toBe(years);
  });

  it('ignores years not tied to experience (review case)', () => {
    const text = 'We have grown 10x in 2 years… 5+ years of experience with TypeScript… 15 years of history';
    expect(minYears(text)).toBe(5);
  });

  it('ignores ages, history, vesting and years with no experience after them', () => {
    expect(minYears('Founded 30 years ago. Must be 18 years old.')).toBeNull();
    expect(minYears('A 4-year vesting schedule.')).toBeNull();
    expect(minYears('8+ years across corporate development')).toBeNull();
    expect(minYears('In 2 years. Experience with Go is a plus.')).toBeNull();
    expect(minYears('No requirement listed.')).toBeNull();
  });
});
