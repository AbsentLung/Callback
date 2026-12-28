import { describe, expect, it } from 'vitest';
import { remotive } from './remotive.js';
import { fakeHttp, loadFixture } from './testing.js';

const fixture = loadFixture('remotive-feed.json') as { jobs: Record<string, unknown>[] };

describe('remotive', () => {
  it('maps the recorded feed, credits Remotive and links to its page', async () => {
    const http = fakeHttp(fixture);
    const feed = await remotive.fetchFeed(http, { seenItemIds: new Set() });
    expect(http.urls).toEqual(['https://remotive.com/api/remote-jobs']);
    expect(feed).toMatchObject({ complete: true, invalidCount: 0, invalidIds: [] });
    expect(feed.postings).toHaveLength(8);
    const first = feed.postings[0]!;
    expect(first).toMatchObject({
      externalId: '2091138', companyName: 'Lemon.io', workSetup: 'remote', employment: 'fullTime',
      url: expect.stringMatching(/^https:\/\/remotive\.com\/remote-jobs\//),
      postedAt: new Date('2026-12-18T17:17:18Z'),
    });
    expect(first.descriptionHtml.startsWith(`<p>Found on <a href="${first.url}">Remotive</a>.</p>`)).toBe(true);
  });

  it('reads places, contract jobs and free-text pay', async () => {
    const { postings } = await remotive.fetchFeed(fakeHttp(fixture), { seenItemIds: new Set() });
    expect(postings[2]).toMatchObject({ locationNames: ['Remote, USA', 'Remote, Canada'], pay: { min: 170_000, max: 200_000, currency: 'USD', interval: 'year' } });
    expect(postings[3]).toMatchObject({ locationNames: [], pay: { min: 35_300, max: 52_000 } });
    expect(postings[4]).toMatchObject({ employment: 'contract', pay: { min: 14, max: 20, interval: 'hour' } });
    expect(postings[0]!.pay).toBeNull();
  });

  it('keeps the id of an invalid posting when it can still be read', async () => {
    const jobs = structuredClone(fixture.jobs);
    delete jobs[0]!.title;
    jobs[1] = { title: 'no id' };
    const feed = await remotive.fetchFeed(fakeHttp({ jobs }), { seenItemIds: new Set() });
    expect(feed).toMatchObject({ invalidCount: 2, invalidIds: ['2091138'] });
    expect(feed.postings).toHaveLength(6);
  });
});
