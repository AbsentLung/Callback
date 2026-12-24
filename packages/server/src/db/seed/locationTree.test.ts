import { describe, expect, it } from 'vitest';
import { ancestorRows } from './locationTree.js';

describe('ancestorRows', () => {
  it('links a node to itself and each ancestor by distance', () => {
    expect(ancestorRows(5, [4, 1])).toEqual([
      { ancestorId: 5, descendantId: 5, depth: 0 },
      { ancestorId: 4, descendantId: 5, depth: 1 },
      { ancestorId: 1, descendantId: 5, depth: 2 },
    ]);
  });

  it('gives a root only its self row', () => {
    expect(ancestorRows(1, [])).toEqual([{ ancestorId: 1, descendantId: 1, depth: 0 }]);
  });
});
