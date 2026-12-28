import { z } from 'zod';
import type { LlmProvider } from '../../llm/llm.js';

// Keeps prompt + reply inside the small local model's default 4k context.
const maxPostingChars = 4000;

export type Picklists = { markets: string[]; sizes: { label: string; minEmployees: number; maxEmployees: number | null }[] };
export type CompanyDetails = { markets: string[]; size: string | null };

const sizeRange = (s: Picklists['sizes'][number]) =>
  `"${s.label}" (${s.minEmployees}${s.maxEmployees === null ? '+' : `–${s.maxEmployees}`} employees)`;

function systemPrompt(lists: Picklists): string {
  return [
    'You read one job posting and say which markets the hiring company works in and how big it is.',
    `Markets: ${lists.markets.map((m) => `"${m}"`).join(', ')}. Sizes: ${lists.sizes.map(sizeRange).join(', ')}.`,
    'Reply with JSON only: {"markets": [{"name": a market from the list, "quote": the exact words of the posting that say so}],',
    '"size": {"label": a size from the list, "quote": the exact words of the posting that say so} or "unknown"}.',
    'Use only what the posting says; never guess. If it does not say, use [] and "unknown".',
  ].join(' ');
}

const evidence = z.object({ quote: z.string().max(300) });
const replySchema = z.object({
  markets: z.array(evidence.extend({ name: z.string() })),
  size: z.union([z.literal('unknown'), evidence.extend({ label: z.string() })]),
});

const squash = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim();

// Markets and size the posting backs up, or null when the reply can't be used.
export function readDetailsReply(reply: string, text: string, lists: Picklists): CompanyDetails | null {
  let json: unknown;
  try {
    json = JSON.parse(reply);
  } catch {
    return null;
  }
  const parsed = replySchema.safeParse(json);
  if (!parsed.success) return null;
  const haystack = squash(text);
  // A quote the posting doesn't contain means the model guessed; drop that answer.
  const backed = (quote: string) => squash(quote).length > 0 && haystack.includes(squash(quote));
  const pick = (names: string[], name: string) => names.find((n) => n.toLowerCase() === name.trim().toLowerCase());
  const markets = parsed.data.markets
    .filter((m) => backed(m.quote))
    .map((m) => pick(lists.markets, m.name))
    .filter((m): m is string => m !== undefined);
  const { size } = parsed.data;
  return {
    markets: [...new Set(markets)],
    size: size === 'unknown' || !backed(size.quote) ? null : pick(lists.sizes.map((s) => s.label), size.label) ?? null,
  };
}

export async function readCompanyDetails(llm: LlmProvider, posting: string, lists: Picklists): Promise<CompanyDetails | null> {
  const text = posting.slice(0, maxPostingChars);
  const reply = await llm.generate({ system: systemPrompt(lists), prompt: `Posting:\n${text}`, json: true, temperature: 0 });
  return readDetailsReply(reply, text, lists);
}
