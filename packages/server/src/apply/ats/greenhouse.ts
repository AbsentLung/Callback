import { z } from 'zod';
import type { JsonGetter } from '../../fetch/sources/http.js';
import type { AtsField } from './fields.js';

// Greenhouse's public job board API (the one Fetch uses), with the job's questions. Only these keys are read.
const questionSchema = z.object({
  label: z.string(),
  required: z.boolean(),
  fields: z.array(z.object({
    name: z.string(),
    values: z.array(z.object({ label: z.string() })).nullish(),
  })),
});
const jobSchema = z.object({
  questions: z.array(questionSchema),
  location_questions: z.array(questionSchema).nullish(),
});

export function greenhouseQuestionsUrl(boardToken: string, jobId: string): string {
  return `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(boardToken)}/jobs/${encodeURIComponent(jobId)}?questions=true`;
}

/** Fields by name, which is the id Greenhouse's page gives each input. One question can have several fields. */
export function greenhouseFields(body: unknown): Map<string, AtsField> {
  const job = jobSchema.parse(body);
  const out = new Map<string, AtsField>();
  for (const q of [...job.questions, ...(job.location_questions ?? [])]) {
    for (const f of q.fields) {
      out.set(f.name, {
        label: q.label.replace(/\s+/g, ' ').trim(), required: q.required, options: (f.values ?? []).map((v) => v.label),
      });
    }
  }
  return out;
}

/** One request per attempt; null when it fails or the reply isn't the shape we know, so the page is read instead. */
export async function loadGreenhouseFields(http: JsonGetter, boardToken: string, jobId: string): Promise<Map<string, AtsField> | null> {
  try {
    return greenhouseFields(await http.getJson(greenhouseQuestionsUrl(boardToken, jobId)));
  } catch {
    return null;
  }
}
