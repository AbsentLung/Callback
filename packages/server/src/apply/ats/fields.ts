import type { BrowserContext, Page } from 'playwright';
import type { FormQuestion } from '../formReader.js';

/** What an ATS's own question data says about one field, keyed as the page keys it (name, id or Ashby path). */
export type AtsField = { label: string; required: boolean; options: string[] };

// One application runs per browser context, so the context holds its ATS's data.
const store = new WeakMap<BrowserContext, Map<string, AtsField>>();

export function setAtsFields(context: BrowserContext, fields: Map<string, AtsField>): void {
  store.set(context, fields);
}

/**
 * The ATS's data decides each matching question's label, whether it's required, and a select's options.
 * The page still decides which questions are there and how to fill them.
 */
export function withAtsFields(page: Page, questions: FormQuestion[]): FormQuestion[] {
  const fields = store.get(page.context());
  if (!fields) return questions;
  return questions.map((q) => {
    const f = fields.get(q.name);
    if (!f) return q;
    return { ...q, label: f.label || q.label, required: f.required || q.required, options: f.options.length ? f.options : q.options };
  });
}
