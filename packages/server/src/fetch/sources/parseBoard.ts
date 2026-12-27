import type { z } from 'zod';
import type { BoardResult, SourcePosting } from './types.js';

// Validates each posting on its own so one odd posting doesn't drop the whole board.
export function parseBoard<S extends z.ZodType>(
  items: unknown[],
  schema: S,
  toPosting: (item: z.infer<S>, raw: unknown) => SourcePosting | null,
): BoardResult {
  const postings: SourcePosting[] = [];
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
