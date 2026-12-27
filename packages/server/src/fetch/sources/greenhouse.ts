import { z } from 'zod';
import { parseBoard } from './parseBoard.js';
import { type JobSource, parseDate } from './types.js';

const jobSchema = z.object({
  id: z.number().int(),
  absolute_url: z.url(),
  title: z.string().min(1),
  // Greenhouse sends the HTML entity-escaped (&lt;p&gt;...).
  content: z.string(),
  location: z.object({ name: z.string() }).nullable(),
  first_published: z.string().nullable().optional(),
  updated_at: z.string().nullable().optional(),
});

const boardSchema = z.object({ jobs: z.array(z.unknown()) });

const escapes: Record<string, string> = { lt: '<', gt: '>', quot: '"', '#39': "'", amp: '&' };

function unescapeOnce(html: string): string {
  return html.replace(/&(lt|gt|quot|#39|amp);/g, (_, name: string) => escapes[name] ?? '');
}

// A single Greenhouse location can hold several places: "Remote, Canada; Remote, United States".
function splitLocations(name: string | undefined): string[] {
  return (name ?? '').split(';').map((s) => s.trim()).filter(Boolean);
}

export const greenhouse: JobSource = {
  name: 'Greenhouse',
  async fetchBoard(http, boardToken) {
    const url = `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(boardToken)}/jobs?content=true`;
    const board = boardSchema.parse(await http.getJson(url));
    return parseBoard(board.jobs, jobSchema, (job, raw) => ({
      externalId: String(job.id),
      url: job.absolute_url,
      title: job.title,
      descriptionHtml: unescapeOnce(job.content),
      locationNames: splitLocations(job.location?.name),
      // This endpoint has no work setup or employment type; normalize infers them from text.
      workSetup: 'unknown',
      employment: 'unknown',
      pay: null,
      postedAt: parseDate(job.first_published ?? job.updated_at),
      raw,
    }));
  },
};
