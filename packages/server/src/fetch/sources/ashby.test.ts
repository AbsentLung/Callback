import { describe, expect, it } from 'vitest';
import { ashby } from './ashby.js';
import { fakeHttp, loadFixture } from './testing.js';

type Board = { jobs: Record<string, unknown>[] };

describe('Ashby source (recorded responses)', () => {
  it('asks the public job board API with compensation', async () => {
    const http = fakeHttp(loadFixture('ashby-mixed.json'));
    await ashby.fetchBoard(http, 'ramp');
    expect(http.urls).toEqual([
      'https://api.ashbyhq.com/posting-api/job-board/ramp?includeCompensation=true',
    ]);
  });

  it('maps a job with secondary locations and a yearly salary', async () => {
    const { postings } = await ashby.fetchBoard(fakeHttp(loadFixture('ashby-mixed.json')), 'ramp');
    expect(postings[0]).toMatchObject({
      externalId: '34413f8d-26bf-4bbc-8ade-eb309a0e2245',
      locationNames: ['New York, NY (HQ)', 'Remote (Canada)', 'Remote (US)', 'Miami, FL'],
      workSetup: 'hybrid',
      employment: 'fullTime',
      pay: { min: 211400, max: 290600, currency: 'USD', interval: 'year' },
      postedAt: new Date('2026-04-07T17:12:35.753+00:00'),
    });
  });

  it('keeps a monthly salary as monthly and leaves no salary as null', async () => {
    const { postings } = await ashby.fetchBoard(fakeHttp(loadFixture('ashby-mixed.json')), 'ramp');
    expect(postings[1]).toMatchObject({
      employment: 'intern',
      pay: { min: 12500, max: 12500, currency: 'USD', interval: 'month' },
    });
    expect(postings[2]!.pay).toBeNull();
  });

  it('drops unlisted jobs without counting them as invalid', async () => {
    const board = loadFixture('ashby-mixed.json') as Board;
    board.jobs[0]!.isListed = false;
    const { postings, invalidCount } = await ashby.fetchBoard(fakeHttp(board), 'ramp');
    expect([postings.length, invalidCount]).toEqual([2, 0]);
  });

  it('skips a malformed job and counts it', async () => {
    const board = loadFixture('ashby-mixed.json') as Board;
    board.jobs[1]!.id = 42;
    const { postings, invalidCount } = await ashby.fetchBoard(fakeHttp(board), 'ramp');
    expect([postings.length, invalidCount]).toEqual([2, 1]);
  });
});
