import { z } from 'zod';
import type { LlmProvider } from '../../llm/llm.js';

export type FitNoteFacts = {
  profileName: string;
  wantedTitles: string[];
  salaryFloor: number;
  setups: string[];
  userYears: number | null;
  userSkills: string[];
  jobTitle: string;
  companyName: string;
  level: string;
  minYears: number | null;
  pay: string | null;
  workSetup: string;
  places: string[];
  description: string;
};

// Keeps prompt + reply inside the small local model's default 4k context.
const maxDescriptionChars = 2000;

const system = [
  'You check one job posting against one person\'s job search and write a short note for them.',
  'Reply with JSON only: {"fits": true or false, "note": "..."}.',
  'The note is one plain sentence of at most 25 words naming the concrete reason: a skill, the level,',
  'years of experience, pay, or place. Write it like a quick note to a friend: no hype, no "exciting",',
  'no "This role", no exclamation marks.',
].join(' ');

export function fitNotePrompt(f: FitNoteFacts): string {
  const years = f.userYears === null ? 'unknown' : `${Math.floor(f.userYears)}`;
  return [
    `Search "${f.profileName}": titles ${f.wantedTitles.join(', ') || 'any'}; pay floor $${f.salaryFloor.toLocaleString('en-US')}; setups ${f.setups.join(', ')}.`,
    `Person: ${years} years of experience; skills ${f.userSkills.join(', ') || 'none listed'}.`,
    `Job: ${f.jobTitle} at ${f.companyName}. Level ${f.level}. Needs ${f.minYears === null ? 'unstated' : `${f.minYears}+`} years.`,
    `Pay ${f.pay ?? 'not listed'}. Setup ${f.workSetup}. Places ${f.places.join('; ') || 'not listed'}.`,
    `Description (start):\n${f.description.slice(0, maxDescriptionChars)}`,
  ].join('\n');
}

const replySchema = z.object({ fits: z.boolean(), note: z.string() });

// Q32's tells of machine-written text; a note containing one is dropped, not shown.
const banned = /\b(delve|thrill(ed|ing)|passionate|leverag(e|ing)|fast-paced|exciting|synerg|as an ai)\b|!/i;

// The note to store, or null when the reply isn't usable.
export function parseFitNote(reply: string): string | null {
  let json: unknown;
  try {
    json = JSON.parse(reply);
  } catch {
    return null;
  }
  const parsed = replySchema.safeParse(json);
  if (!parsed.success) return null;
  const note = parsed.data.note.replace(/\s*[—–]\s*/g, ', ').replace(/\s+/g, ' ').trim();
  if (note.length < 10 || note.length > 200 || banned.test(note)) return null;
  return note;
}

export async function writeFitNote(llm: LlmProvider, facts: FitNoteFacts): Promise<string | null> {
  const reply = await llm.generate({ system, prompt: fitNotePrompt(facts), json: true, temperature: 0.2 });
  return parseFitNote(reply);
}
