import { describe, expect, it } from 'vitest';
import { lever } from './lever.js';
import { fakeHttp, loadFixture } from './testing.js';

type Posting = Record<string, unknown>;

describe('Lever source (recorded responses)', () => {
  it('asks the public postings API', async () => {
    const http = fakeHttp(loadFixture('lever-palantir.json'));
    await lever.fetchBoard(http, 'palantir');
    expect(http.urls).toEqual(['https://api.lever.co/v0/postings/palantir?mode=json']);
  });

  it('maps each posting', async () => {
    const { postings, invalidCount } = await lever.fetchBoard(fakeHttp(loadFixture('lever-palantir.json')), 'palantir');
    expect(invalidCount).toBe(0);
    expect(postings.map((p) => [p.title, p.workSetup, p.employment])).toEqual([
      ['Backend Software Engineer - Application Development', 'hybrid', 'fullTime'],
      ['Administrative Business Partner', 'onsite', 'fullTime'],
      ['Deployment Strategist, Internship', 'onsite', 'intern'],
    ]);
    expect(postings[0]).toMatchObject({
      externalId: '10dfc8bc-99ad-4ca2-ab76-853cb90a92c2',
      url: 'https://jobs.lever.co/palantir/10dfc8bc-99ad-4ca2-ab76-853cb90a92c2',
      locationNames: ['London, United Kingdom'],
      pay: null,
      postedAt: new Date(1710188707256),
    });
  });

  it('joins the intro, the titled lists and the closing section', async () => {
    const { postings } = await lever.fetchBoard(fakeHttp(loadFixture('lever-palantir.json')), 'palantir');
    const html = postings[0]!.descriptionHtml;
    expect(html).toContain('<h3>');
    expect(html.indexOf('<h3>')).toBeGreaterThan(0);
  });

  it('maps a structured salary range', async () => {
    const items = loadFixture('lever-palantir.json') as Posting[];
    items[0]!.salaryRange = { min: 150000, max: 200000, currency: 'GBP', interval: 'per-year-salary' };
    items[1]!.salaryRange = { min: 1, max: 2, currency: 'GBP', interval: 'one-time' };
    const { postings } = await lever.fetchBoard(fakeHttp(items), 'palantir');
    expect(postings[0]!.pay).toEqual({ min: 150000, max: 200000, currency: 'GBP', interval: 'year' });
    expect(postings[1]!.pay).toBeNull();
  });

  it('handles an empty board', async () => {
    const result = await lever.fetchBoard(fakeHttp(loadFixture('lever-empty.json')), 'spotify');
    expect(result).toEqual({ postings: [], invalidCount: 0 });
  });

  it('skips a malformed posting and counts it', async () => {
    const items = loadFixture('lever-palantir.json') as Posting[];
    items[2]!.hostedUrl = 'not a url';
    const { postings, invalidCount } = await lever.fetchBoard(fakeHttp(items), 'palantir');
    expect([postings.length, invalidCount]).toEqual([2, 1]);
  });
});
