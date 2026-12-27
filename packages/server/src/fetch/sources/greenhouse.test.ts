import { describe, expect, it } from 'vitest';
import { greenhouse } from './greenhouse.js';
import { fakeHttp, loadFixture } from './testing.js';

type Board = { jobs: Record<string, unknown>[] };

describe('Greenhouse source (recorded responses)', () => {
  it('asks the public board API for jobs with content', async () => {
    const http = fakeHttp(loadFixture('greenhouse-mixed.json'));
    await greenhouse.fetchBoard(http, 'gitlab');
    expect(http.urls).toEqual(['https://boards-api.greenhouse.io/v1/boards/gitlab/jobs?content=true']);
  });

  it('maps each job to a posting', async () => {
    const { postings, invalidCount } = await greenhouse.fetchBoard(
      fakeHttp(loadFixture('greenhouse-mixed.json')), 'gitlab',
    );
    expect(invalidCount).toBe(0);
    expect(postings).toHaveLength(3);
    expect(postings[0]).toMatchObject({
      externalId: '8853843002',
      url: 'https://job-boards.greenhouse.io/gitlab/jobs/8853843002',
      title: 'Director of Engineering, Database Excellence',
      locationNames: ['Remote, Canada', 'Remote, United States'],
      workSetup: 'unknown',
      employment: 'unknown',
      pay: null,
      postedAt: new Date('2026-09-29T16:09:55-04:00'),
    });
  });

  it('unescapes the HTML content once', async () => {
    const { postings } = await greenhouse.fetchBoard(fakeHttp(loadFixture('greenhouse-mixed.json')), 'gitlab');
    expect(postings[0]!.descriptionHtml.startsWith('<div class="content-intro">')).toBe(true);
    expect(postings[0]!.descriptionHtml).not.toContain('&lt;');
  });

  it('keeps the untouched job as raw', async () => {
    const board = loadFixture('greenhouse-mixed.json') as Board;
    const { postings } = await greenhouse.fetchBoard(fakeHttp(board), 'gitlab');
    expect(postings[1]!.raw).toEqual(board.jobs[1]);
  });

  it('skips a malformed job and counts it', async () => {
    const board = loadFixture('greenhouse-mixed.json') as Board;
    delete board.jobs[0]!.title;
    const { postings, invalidCount } = await greenhouse.fetchBoard(fakeHttp(board), 'gitlab');
    expect(postings).toHaveLength(2);
    expect(invalidCount).toBe(1);
  });

  it('rejects a response that is not a board', async () => {
    await expect(greenhouse.fetchBoard(fakeHttp({ error: 'nope' }), 'gitlab')).rejects.toThrow();
  });
});
