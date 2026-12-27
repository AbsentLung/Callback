import { type ResumeParseResult, resumeParseResultSchema } from '@callback/shared';
import mammoth from 'mammoth';
import { extractText } from 'unpdf';
import type { LlmProvider } from '../../llm/llm.js';
import type { DocumentKind } from '../documentUpload.js';
import { HttpError } from '../errors.js';

// Ollama's default 4k-token context must hold the instructions, the resume and the JSON reply.
export const maxResumeChars = 8000;

async function rawText(bytes: Uint8Array, kind: DocumentKind): Promise<string> {
  try {
    return kind === 'pdf'
      ? (await extractText(bytes, { mergePages: true })).text
      : (await mammoth.extractRawText({ buffer: Buffer.from(bytes) })).value;
  } catch (err) {
    throw new HttpError(422, "Couldn't read text from the resume file", { cause: err });
  }
}

export async function extractResumeText(bytes: Uint8Array, kind: DocumentKind): Promise<string> {
  const text = await rawText(bytes, kind);
  return text.replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
}

const system = `You extract facts from a resume into JSON. Copy facts exactly; never invent anything.
Return one JSON object with exactly these keys:
{"basics":{"fullName":string|null,"email":string|null,"phone":string|null,"linkedinUrl":string|null,"githubUrl":string|null},
"skills":[{"name":string,"years":integer|null}],
"workHistory":[{"company":string,"title":string,"startDate":"YYYY-MM-DD","endDate":"YYYY-MM-DD"|null}],
"education":[{"school":string,"degree":"highSchool"|"associate"|"bachelor"|"master"|"doctorate"|"other","fieldOfStudy":string|null,"startDate":"YYYY-MM-DD"|null,"endDate":"YYYY-MM-DD"|null,"gpa":number|null}]}
Use null for anything the resume doesn't say. Use day 01 when only a month is given, and January 01 when only a year is given.
endDate is null for a current job. URLs must be full, starting with https://.`;

// Small models write "" for unknowns; the schema wants null.
function emptyStringsToNull(value: unknown): unknown {
  if (value === '') return null;
  if (Array.isArray(value)) return value.map(emptyStringsToNull);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, emptyStringsToNull(v)]));
  }
  return value;
}

export function parseLlmReply(reply: string): ResumeParseResult {
  let json: unknown;
  try {
    json = JSON.parse(reply);
  } catch {
    throw new HttpError(502, "Couldn't read the resume; try again");
  }
  const parsed = resumeParseResultSchema.safeParse(emptyStringsToNull(json));
  if (!parsed.success) throw new HttpError(502, "Couldn't read the resume; try again");
  return parsed.data;
}

export const resumePrompt = (text: string) => `Resume:\n${text.slice(0, maxResumeChars)}`;

export async function parseResume(
  llm: LlmProvider,
  bytes: Uint8Array,
  kind: DocumentKind,
): Promise<ResumeParseResult> {
  const text = await extractResumeText(bytes, kind);
  if (!text) throw new HttpError(422, 'No text found in the resume (is it a scanned image?)');
  let reply: string;
  try {
    reply = await llm.generate({
      system,
      prompt: resumePrompt(text),
      json: true,
      temperature: 0,
    });
  } catch (err) {
    throw new HttpError(502, 'The resume reader is unavailable', { cause: err });
  }
  return parseLlmReply(reply);
}
