import type { BrowserContext, Page, Response } from 'playwright';
import { z } from 'zod';
import type { FormQuestion } from '../formReader.js';

// The form Ashby's own page loads (POST /api/non-user-graphql?op=ApiJobPosting). Apply never sends that request
// itself (Joey): it only reads the response the page already gets. Only these keys are read.
const postingSchema = z.object({
  data: z.object({
    jobPosting: z.object({
      applicationForm: z.object({
        sections: z.array(z.object({
          fieldEntries: z.array(z.object({
            isRequired: z.boolean(),
            isHidden: z.boolean().nullish(),
            field: z.object({
              path: z.string(),
              title: z.string(),
              selectableValues: z.array(z.object({ label: z.string() })).nullish(),
            }),
          })),
        })),
      }),
    }).nullable(),
  }),
});

export type AshbyField = { label: string; required: boolean; options: string[] };

// Latest form per browser context; one application runs per context.
const forms = new WeakMap<BrowserContext, Map<string, AshbyField>>();
const watched = new WeakSet<BrowserContext>();

function isPostingResponse(res: Response): boolean {
  const url = new URL(res.url());
  return url.hostname.endsWith('ashbyhq.com') && url.pathname.endsWith('/non-user-graphql')
    && url.searchParams.get('op') === 'ApiJobPosting';
}

/** Ashby's fields by path. Throws if the response isn't the shape we know, so the page's own read is used. */
export function ashbyFields(body: unknown): Map<string, AshbyField> {
  const posting = postingSchema.parse(body).data.jobPosting;
  const out = new Map<string, AshbyField>();
  for (const entry of posting?.applicationForm.sections.flatMap((s) => s.fieldEntries) ?? []) {
    if (entry.isHidden) continue;
    out.set(entry.field.path, {
      label: entry.field.title.replace(/\s+/g, ' ').trim(),
      required: entry.isRequired,
      options: (entry.field.selectableValues ?? []).map((v) => v.label),
    });
  }
  return out;
}

export function isWatchingAshby(context: BrowserContext): boolean {
  return watched.has(context);
}

/** Start listening before the job page loads: the form arrives once, while the page starts. */
export function watchAshbyForm(context: BrowserContext): void {
  if (watched.has(context)) return;
  watched.add(context);
  context.on('response', (res) => {
    if (!isPostingResponse(res)) return;
    res.json().then((body: unknown) => {
      try {
        forms.set(context, ashbyFields(body));
      } catch {
        // Unknown shape: leave the page's own read in charge.
      }
    }, () => undefined);
  });
}

/**
 * On an Ashby form, Ashby's data decides each field's label and whether it's required (its page only shows that
 * with a CSS class), and the options of a select. The page still decides which questions are there and how to fill them.
 */
export function withAshbyQuestions(page: Page, questions: FormQuestion[]): FormQuestion[] {
  const fields = forms.get(page.context());
  if (!fields) return questions;
  return questions.map((q) => {
    const f = fields.get(q.name);
    if (!f) return q;
    return { ...q, label: f.label || q.label, required: f.required || q.required, options: f.options.length ? f.options : q.options };
  });
}
