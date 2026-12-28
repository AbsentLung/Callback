import type { z } from 'zod';
import type { SourcePosting } from './types.js';

// Validates each posting on its own so one odd posting doesn't drop the whole board.
// P is BoardPosting for job boards, which also name the company.
export function parseBoard<S extends z.ZodType, P extends SourcePosting = SourcePosting>(
  items: unknown[],
  schema: S,
  toPosting: (item: z.infer<S>, raw: unknown) => P | null,
): { postings: P[]; invalidCount: number } {
  const postings: P[] = [];
  let invalidCount = 0;
  for (const raw of items) {
    const parsed = schema.safeParse(raw);
    if (!parsed.success) {
      invalidCount++;
      continue;
    }
    const posting = toPosting(parsed.data, raw);
    if (posting) postings.push(posting);
  }
  return { postings, invalidCount };
}
