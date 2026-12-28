import { employmentTypes } from '@callback/shared';
import { z } from 'zod';
import type { LlmProvider } from '../../llm/llm.js';
import { htmlToText } from '../normalize/text.js';
import type { HnJobs } from './hnParse.js';

// Keeps prompt + reply inside the small local model's default 4k context.
const maxCommentChars = 4000;

const system = [
  'You read one comment from a Hacker News "Who is hiring?" thread and list the jobs it offers.',
  'Reply with JSON only: {"company": string or null, "roles": [{"title": string, "locations": [string],',
  `"remote": true or false, "employment": one of ${employmentTypes.map((e) => `"${e}"`).join(', ')}}]}.`,
  'Use only what the comment says; never guess. One entry per distinct role.',
  'If the comment is not a job post (a moderator note, a question, a reply), use {"company": null, "roles": []}.',
].join(' ');

const replySchema = z.object({
  company: z.string().nullable(),
  roles: z.array(z.object({
    title: z.string(),
    locations: z.array(z.string()),
    remote: z.boolean(),
    employment: z.enum(employmentTypes),
  })),
});

const squash = (s: string) => s.toLowerCase().replace(/\s+/g, ' ');

export type LlmRead = HnJobs | 'notAJob' | null;

// Jobs the model found, 'notAJob', or null when the reply can't be trusted (tried again next run).
export function readLlmReply(reply: string, text: string): LlmRead {
  let json: unknown;
  try {
    json = JSON.parse(reply);
  } catch {
    return null;
  }
  const parsed = replySchema.safeParse(json);
  if (!parsed.success) return null;
  const { company, roles } = parsed.data;
  if (company === null || roles.length === 0) return 'notAJob';
  const haystack = squash(text);
  const companyName = company.trim();
  // A name or title the comment doesn't contain was made up; don't store it.
  if (!companyName || !haystack.includes(squash(companyName))) return null;
  const kept = roles.filter((r) => r.title.trim() && r.title.length <= 120 && haystack.includes(squash(r.title.trim())));
  if (kept.length === 0) return null;
  return {
    companyName,
    roles: kept.map((r) => ({
      title: r.title.trim(),
      locationNames: r.locations.map((l) => l.trim()).filter(Boolean).map((l) => (r.remote ? `Remote, ${l}` : l)),
      workSetup: r.remote ? 'remote' : 'unknown',
      employment: r.employment,
      // Pay written in the text is picked up by normalize's salary parser.
      pay: null,
    })),
  };
}

// For comments the first-line rules can't read (Q17).
export async function readHnCommentWithLlm(llm: LlmProvider, html: string): Promise<LlmRead> {
  const text = htmlToText(html).slice(0, maxCommentChars);
  const reply = await llm.generate({ system, prompt: `Comment:\n${text}`, json: true, temperature: 0 });
  return readLlmReply(reply, text);
}
