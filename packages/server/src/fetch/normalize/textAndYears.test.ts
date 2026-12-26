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
    ['5-10+ years of front-line enterprise sales leadership', 5],
    ['8+ years across corporate development, including 5+ years leading acquisitions', 8],
  ])('%s → %i', (text, years) => {
    expect(minYears(text)).toBe(years);
  });

  it('ignores ages, history and plain text without years', () => {
    expect(minYears('Founded 30 years ago. Must be 18 years old.')).toBeNull();
    expect(minYears('A 4-year vesting schedule.')).toBeNull();
    expect(minYears('No requirement listed.')).toBeNull();
  });
});
