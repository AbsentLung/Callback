import { describe, expect, it } from 'vitest';
import { hackerNews } from './hackerNews.js';
import { applyUrlOf, parseHnComment } from './hnParse.js';
import { payOf } from './pay.js';
import { fakeHttpByUrl, loadFixture } from './testing.js';

const fixture = loadFixture('hn-thread.json') as Record<string, { id: number; time: number; text?: string }>;
const comment = (id: number) => fixture[`https://hacker-news.firebaseio.com/v0/item/${id}.json`]!.text ?? '';
const decemberThreadStart = new Date(1796140900 * 1000);

describe('parseHnComment (recorded December 2026 thread)', () => {
  it('reads company, role, places, setup, employment and pay from the first line', () => {
    expect(parseHnComment(comment(50728350))).toEqual({
      companyName: 'Common Prefix',
      roles: [{
        title: 'Senior Software Engineer', locationNames: ['Athens, Greece'], workSetup: 'remote', employment: 'fullTime',
        pay: { min: 80_000, max: 160_000, currency: 'USD', interval: 'year' },
      }],
    });
  });

  it('makes one job per role listed', () => {
    expect(parseHnComment(comment(50922007))?.roles.map((r) => r.title)).toEqual(['Senior Software Engineer', 'Software Engineer']);
    expect(parseHnComment(comment(50904562))?.roles.map((r) => r.title)).toEqual(['Software Engineer', 'Data Analyst']);
    expect(parseHnComment(comment(50911461))?.roles.map((r) => r.title)).toEqual(['Infrastructure / Platform Engineer']);
  });

  it('drops YC tags from the company and marks places inside "Remote (...)" as remote', () => {
    const thunder = parseHnComment(comment(50732431))!;
    expect(thunder.companyName).toBe('Thunder Compute');
    expect(thunder.roles[0]).toMatchObject({ locationNames: ['San Francisco'], workSetup: 'onsite' });
    expect(parseHnComment(comment(50880351))?.roles[0]).toMatchObject({
      locationNames: ['Remote, US', 'Remote, Canada'], employment: 'partTime',
      pay: { min: 25, max: 25, currency: 'USD', interval: 'hour' },
    });
    expect(parseHnComment(comment(50919474))?.roles[0]).toMatchObject({ locationNames: ['Berlin'], workSetup: 'hybrid' });
  });

  it('returns null when the first line has no role to read', () => {
    for (const id of [50717496, 50717623, 50733378, 50734057, 50748231]) expect(parseHnComment(comment(id))).toBeNull();
  });
});

describe('payOf and applyUrlOf', () => {
  it('reads ranges with or without symbols and k', () => {
    expect(payOf('220K–300K')).toEqual({ min: 220_000, max: 300_000, currency: null, interval: 'year' });
    expect(payOf('$90,000 - $150,000 USD')).toEqual({ min: 90_000, max: 150_000, currency: 'USD', interval: 'year' });
    expect(payOf('$35,3k- $52k')).toMatchObject({ min: 35_300, max: 52_000 });
    expect(payOf('$3.5k–$5k/month')).toMatchObject({ min: 3500, max: 5000, interval: 'month' });
    expect(payOf('Visa sponsorship')).toBeNull();
  });

  it('prefers a job or ATS link over the homepage, and skips HN and social links', () => {
    const html = '<a href="https://news.ycombinator.com/item?id=1">x</a> <a href="https://acme.dev">site</a> <a href="https://jobs.ashbyhq.com/acme/1">apply</a>';
    expect(applyUrlOf(html)).toBe('https://jobs.ashbyhq.com/acme/1');
    expect(applyUrlOf('<a href="https://www.linkedin.com/in/x">me</a> <a href="https://acme.dev">site</a>')).toBe('https://acme.dev');
    expect(applyUrlOf('no links')).toBeNull();
  });
});

describe('hackerNews.fetchFeed', () => {
  it('finds the current "Who is hiring?" thread and closes jobs from before it', async () => {
    const http = fakeHttpByUrl(fixture);
    const feed = await hackerNews.fetchFeed(http, { seenItemIds: new Set() });
    expect(http.urls.slice(0, 2)).toEqual([
      'https://hacker-news.firebaseio.com/v0/user/whoishiring.json',
      'https://hacker-news.firebaseio.com/v0/item/50716606.json',
    ]);
    expect(feed.closePostedBefore).toEqual(decemberThreadStart);
    expect(feed.complete).toBe(false);
    expect(feed.invalidCount).toBe(0);
    // 25 comments: 7 deleted, 5 the rules can't read, 13 parsed into 22 roles.
    expect(feed.unparsed).toBe(5);
    expect(feed.itemsSeen).toHaveLength(20);
    expect(feed.postings).toHaveLength(22);
    expect(feed.postings.find((p) => p.externalId === '50922007:1')).toMatchObject({
      companyName: 'Exponent', title: 'Software Engineer', url: 'https://exponentfi.com/careers',
    });
  });

  it('falls back to the comment link and skips comments already seen', async () => {
    const http = fakeHttpByUrl(fixture);
    const all = await hackerNews.fetchFeed(fakeHttpByUrl(fixture), { seenItemIds: new Set() });
    const feed = await hackerNews.fetchFeed(http, { seenItemIds: new Set(all.itemsSeen) });
    expect(feed.postings).toEqual([]);
    // Only the thread lookup and the 5 unread comments are fetched again.
    expect(http.urls).toHaveLength(2 + 5);
    expect(all.postings.find((p) => p.companyName === 'Affiliate Group')?.url).toBe('https://news.ycombinator.com/item?id=50904562');
  });

  it('skips a comment whose request fails and keeps the rest', async () => {
    const http = fakeHttpByUrl(fixture);
    const failing = new Set([50717119, 50728350]);
    const feed = await hackerNews.fetchFeed({
      getJson: async (url) => {
        if ([...failing].some((id) => url.endsWith(`/${id}.json`))) throw new Error('HTTP 503');
        return http.getJson(url);
      },
    }, { seenItemIds: new Set() });
    expect(feed.failed).toBe(2);
    expect(feed.itemsSeen).toHaveLength(18);
    expect(feed.itemsSeen).not.toContain('50728350');
    expect(feed.postings).toHaveLength(20);
  });

  it('stops after 5 failures in a row, keeping what it already read', async () => {
    const http = fakeHttpByUrl(fixture);
    let comments = 0;
    const feed = await hackerNews.fetchFeed({
      getJson: async (url) => {
        if (!url.includes('/item/') || url.endsWith('/50716606.json')) return http.getJson(url);
        if (++comments <= 2) return http.getJson(url);
        throw new Error('HTTP 429');
      },
    }, { seenItemIds: new Set() });
    expect(comments).toBe(2 + 5);
    expect(feed.failed).toBe(5);
    // The two comments read before the failures are still handled.
    expect((feed.itemsSeen?.length ?? 0) + (feed.unparsed ?? 0)).toBe(2);
  });

  it('asks the LLM about comments the rules can not read, keeping only the ones it could read', async () => {
    const prompts: string[] = [];
    const llm = {
      async generate({ prompt }: { prompt: string }) {
        prompts.push(prompt);
        if (prompt.includes('Zoo')) return JSON.stringify({ company: 'Zoo', roles: [{ title: 'all roles', locations: ['Los Angeles'], remote: false, employment: 'fullTime' }] });
        if (prompt.includes("sorry this didn't hit the frontpage")) return JSON.stringify({ company: null, roles: [] });
        if (prompt.includes('FUTO')) throw new Error('Ollama timeout');
        return 'not json';
      },
    };
    const feed = await hackerNews.fetchFeed(fakeHttpByUrl(fixture), { seenItemIds: new Set(), llm });
    expect(prompts).toHaveLength(5);
    expect(feed.postings.find((p) => p.companyName === 'Zoo')).toMatchObject({ externalId: '50748231:0', title: 'all roles' });
    // The moderator note and the unusable replies are handled; only the timed-out call is retried.
    expect(feed.itemsSeen).toEqual(expect.arrayContaining(['50748231', '50733378', '50717496', '50734057']));
    expect(feed.itemsSeen).not.toContain('50717623');
    expect(feed).toMatchObject({ unparsed: 1, llmFailed: 1, llmUnusable: 2 });
  });

  it('stops asking the LLM after 3 failed calls in a row, leaving those comments for next run', async () => {
    let calls = 0;
    const llm = { async generate() { calls++; throw new Error('Ollama timeout'); } };
    const feed = await hackerNews.fetchFeed(fakeHttpByUrl(fixture), { seenItemIds: new Set(), llm });
    expect(calls).toBe(3);
    expect(feed).toMatchObject({ unparsed: 5, llmFailed: 3 });
  });
});
