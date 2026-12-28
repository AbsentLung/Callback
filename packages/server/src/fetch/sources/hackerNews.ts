import { z } from 'zod';
import { readHnCommentWithLlm } from './hnLlm.js';
import { applyUrlOf, type HnJobs, parseHnComment } from './hnParse.js';
import type { JsonGetter } from './http.js';
import type { BoardPosting, BoardSource } from './types.js';

// HN's official API; robots.txt allows *.json on this host, and the polite client spaces calls.
const api = 'https://hacker-news.firebaseio.com/v0';
const commentUrl = (id: number) => `https://news.ycombinator.com/item?id=${id}`;

const userSchema = z.object({ submitted: z.array(z.number().int()) });
const itemSchema = z.object({
  id: z.number().int(),
  time: z.number().int(),
  title: z.string().optional(),
  text: z.string().optional(),
  kids: z.array(z.number().int()).optional(),
  deleted: z.boolean().optional(),
  dead: z.boolean().optional(),
});
type Item = z.infer<typeof itemSchema>;

// whoishiring posts three threads a month; only "Who is hiring?" holds job posts.
const threadsToCheck = 6;
// Bounds one run (about 10 minutes at 1.5 s a call); the rest wait for the next run.
const maxCommentsPerRun = 400;
// This many failed calls in a row means HN is down or blocking us: stop, keeping what we have.
const maxFailuresInARow = 5;
// About 10 s each on the local ~4B model; the rest wait for the next run.
const maxLlmCallsPerRun = 40;
// A stuck or missing Ollama: stop asking for this run instead of waiting out every timeout.
const maxLlmFailuresInARow = 3;

async function currentThread(http: JsonGetter): Promise<Item | null> {
  const { submitted } = userSchema.parse(await http.getJson(`${api}/user/whoishiring.json`));
  for (const id of submitted.slice(0, threadsToCheck)) {
    const item = itemSchema.parse(await http.getJson(`${api}/item/${id}.json`));
    if (/^Ask HN: Who is hiring\?/i.test(item.title ?? '')) return item;
  }
  return null;
}

function postingsOf(item: Item, parsed: HnJobs, raw: unknown): BoardPosting[] {
  const html = item.text ?? '';
  const url = applyUrlOf(html) ?? commentUrl(item.id);
  return parsed.roles.map((role, i) => ({
    externalId: `${item.id}:${i}`,
    companyName: parsed.companyName,
    url,
    title: role.title,
    descriptionHtml: html,
    locationNames: role.locationNames,
    workSetup: role.workSetup,
    employment: role.employment,
    pay: role.pay,
    postedAt: new Date(item.time * 1000),
    raw,
  }));
}

export const hackerNews: BoardSource = {
  name: 'Hacker News',
  async fetchFeed(http, { seenItemIds, llm }) {
    const thread = await currentThread(http);
    if (!thread) return { postings: [], invalidCount: 0, complete: false };
    const postings: BoardPosting[] = [];
    const itemsSeen: string[] = [];
    let invalidCount = 0;
    let unparsed = 0;
    let failed = 0;
    let failedInARow = 0;
    let llmCalls = 0;
    let llmFailed = 0;
    let llmFailedInARow = 0;
    let llmUnusable = 0;
    const fresh = (thread.kids ?? []).filter((id) => !seenItemIds.has(String(id))).slice(0, maxCommentsPerRun);
    for (const id of fresh) {
      let raw: unknown;
      try {
        raw = await http.getJson(`${api}/item/${id}.json`);
        failedInARow = 0;
      } catch {
        // Left unseen, so the next run asks again.
        failed++;
        if (++failedInARow >= maxFailuresInARow) break;
        continue;
      }
      const item = itemSchema.safeParse(raw);
      if (!item.success) {
        invalidCount++;
        continue;
      }
      if (item.data.deleted || item.data.dead) {
        itemsSeen.push(String(id));
        continue;
      }
      let parsed: HnJobs | 'notAJob' | 'unusable' | null = parseHnComment(item.data.text ?? '');
      // Rules first; the LLM reads the rest (Q17). Unseen only when the model wasn't asked or
      // its call failed: at temperature 0 an unusable reply would just come back the same.
      if (!parsed && llm && llmCalls < maxLlmCallsPerRun && llmFailedInARow < maxLlmFailuresInARow) {
        llmCalls++;
        try {
          parsed = (await readHnCommentWithLlm(llm, item.data.text ?? '')) ?? 'unusable';
          llmFailedInARow = 0;
        } catch {
          llmFailed++;
          llmFailedInARow++;
        }
      }
      if (!parsed) {
        unparsed++;
        continue;
      }
      if (parsed === 'unusable') llmUnusable++;
      if (parsed !== 'notAJob' && parsed !== 'unusable') postings.push(...postingsOf(item.data, parsed, raw));
      itemsSeen.push(String(id));
    }
    return {
      postings, invalidCount, unparsed, failed, llmFailed, llmUnusable, itemsSeen,
      // Jobs from older threads close; HN jobs are never closed by being "missing".
      complete: false,
      closePostedBefore: new Date(thread.time * 1000),
    };
  },
};
