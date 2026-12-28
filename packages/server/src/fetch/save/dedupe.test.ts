import { describe, expect, it } from 'vitest';
import { assignDuplicates, type DedupeRow } from './dedupe.js';

const day = (n: number) => new Date(Date.UTC(2026, 11, n));
const row = (id: number, locationId: number | null, extra: Partial<DedupeRow> = {}): DedupeRow => ({
  id, titleKey: 'senior software engineer', sourceName: 'Greenhouse', careerPage: true, firstSeen: day(id), locationId, ...extra,
});

describe('assignDuplicates', () => {
  it('links a later copy in the same place to the earliest one', () => {
    const result = assignDuplicates([row(1, 10), row(2, 10, { sourceName: 'Ashby' })]);
    expect(Object.fromEntries(result)).toEqual({ 1: null, 2: 1 });
  });

  it('prefers the career-page copy over an aggregator, even if the aggregator came first', () => {
    const result = assignDuplicates([row(1, 10, { sourceName: 'Remotive', careerPage: false }), row(2, 10)]);
    expect(Object.fromEntries(result)).toEqual({ 1: 2, 2: null });
  });

  it('needs a shared location and the same title key', () => {
    const result = assignDuplicates([
      row(1, 10), row(2, 11), row(3, null), row(4, null), row(5, 10, { titleKey: 'staff engineer' }),
    ]);
    expect([...result.values()]).toEqual([null, null, null, null, null]);
  });

  it('joins a chain of jobs that each share a place with the next', () => {
    // Job 2 lists both cities, so 1 and 3 end up in one group through it.
    const lever = { sourceName: 'Lever' };
    const result = assignDuplicates([row(1, 10), row(2, 10, lever), row(2, 11, lever), row(3, 11, { sourceName: 'Ashby' })]);
    expect(Object.fromEntries(result)).toEqual({ 1: null, 2: 1, 3: 1 });
  });

  it('never links two postings on the same source', () => {
    // Recorded case: Ramp posts "Customer Experience Associate" and its "(Evening Shift)" twin.
    const result = assignDuplicates([row(1, 10), row(2, 10), row(3, 10, { sourceName: 'Lever' })]);
    expect(Object.fromEntries(result)).toEqual({ 1: null, 2: null, 3: 1 });
  });
});
