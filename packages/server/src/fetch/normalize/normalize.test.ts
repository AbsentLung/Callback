import { describe, expect, it } from 'vitest';
import { ashby } from '../sources/ashby.js';
import { greenhouse } from '../sources/greenhouse.js';
import { lever } from '../sources/lever.js';
import { fakeHttp, loadFixture } from '../sources/testing.js';
import type { JobSource, SourcePosting } from '../sources/types.js';
import { createLocationResolver } from './locations.js';
import { normalizePosting } from './normalize.js';
import { idOf, seededLocationRows } from './testing.js';

const rows = seededLocationRows();
const resolve = createLocationResolver(rows);

async function normalized(source: JobSource, fixture: string) {
  const { postings } = await source.fetchBoard(fakeHttp(loadFixture(fixture)), 'board');
  return postings.map((p) => normalizePosting(p, resolve));
}

describe('normalizePosting (recorded responses)', () => {
  it('Greenhouse: salary from the text, remote inferred from the location', async () => {
    const [director] = await normalized(greenhouse, 'greenhouse-mixed.json');
    expect(director).toMatchObject({
      title: 'Director of Engineering, Database Excellence',
      titleKey: 'director of engineering database excellence',
      level: 'director',
      workSetup: 'remote',
      salaryMin: 230400,
      salaryMax: 345600,
      currency: 'USD',
      // "Remote, Canada" isn't in the seeded tree, so only the US row is kept.
      locations: [{ locationId: idOf(rows, 'United States'), remote: true }],
    });
    expect(director!.summary).not.toMatch(/<|&lt;/);
  });

  it('Lever: keeps the source work setup and employment', async () => {
    const [, , intern] = await normalized(lever, 'lever-palantir.json');
    expect(intern).toMatchObject({
      workSetup: 'onsite',
      employment: 'intern',
      level: 'intern',
      salaryMin: null,
      locations: [{ locationId: idOf(rows, 'Paris'), remote: false }],
    });
  });

  it('Ashby: trims the title, annualizes monthly pay, keeps each resolvable place', async () => {
    const [security, internJob, analyst] = await normalized(ashby, 'ashby-mixed.json');
    expect(security).toMatchObject({
      title: 'Software Engineer, Security, Cloud',
      workSetup: 'hybrid',
      minYears: 5,
      salaryMin: 211400,
      salaryMax: 290600,
      locations: [
        { locationId: idOf(rows, 'New York City'), remote: false },
        { locationId: idOf(rows, 'United States'), remote: true },
      ],
    });
    expect(internJob).toMatchObject({ salaryMin: 150000, salaryMax: 150000, currency: 'USD' });
    // Its only "$10,000 per year" is a benefit, not pay.
    expect(analyst).toMatchObject({ salaryMin: null, locations: [] });
  });

  it('falls back to the title for employment and work setup', () => {
    const posting: SourcePosting = {
      externalId: '1', url: 'https://x.example/1', title: 'Contract Data Engineer (Remote)',
      descriptionHtml: '<p>Hi</p>', locationNames: ['London, UK', 'London'], workSetup: 'unknown',
      employment: 'unknown', pay: null, postedAt: null, raw: {},
    };
    expect(normalizePosting(posting, resolve)).toMatchObject({
      employment: 'contract',
      workSetup: 'remote',
      locations: [{ locationId: idOf(rows, 'London'), remote: false }],
    });
  });
});
