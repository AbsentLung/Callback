import type { Page } from 'playwright';
import { z } from 'zod';
import type { FormQuestion, QuestionKind } from '../formReader.js';

// One hidden `cards[<id>][baseTemplate]` input per question card, as Lever renders it. Fields map to
// `cards[<id>][field<i>]` in order. Only these keys are read; the template carries more (ids, a secret).
const cardSchema = z.object({
  fields: z.array(z.object({
    type: z.string(),
    text: z.string(),
    required: z.boolean().optional(),
    options: z.array(z.object({ text: z.string() })).optional(),
  })),
});

const kinds: Record<string, QuestionKind> = {
  'text': 'text', 'textarea': 'textarea', 'multiple-choice': 'radio', 'multiple-select': 'checkboxes', 'dropdown': 'select',
};

type LeverPage = { templates: { name: string; value: string }[]; labels: Record<string, string> };

// Runs inside the page, so it must not reference anything outside itself.
function readLeverInPage(): LeverPage {
  const root = document.querySelector('[data-callback-form]');
  const templates = [...(root?.querySelectorAll<HTMLInputElement>('input[name$="[baseTemplate]"]') ?? [])]
    .map((el) => ({ name: el.name, value: el.value }));
  // Lever's <label> wraps help text and dropdown widgets; the question itself is in .application-label.
  const labels: Record<string, string> = {};
  for (const q of root?.querySelectorAll('.application-question') ?? []) {
    const label = q.querySelector('.application-label');
    const field = q.querySelector<HTMLInputElement>('input[name], select[name], textarea[name]');
    if (!label || !field || field.type === 'hidden') continue;
    const text = [...label.childNodes].filter((n) => !(n instanceof Element && n.matches('.required, [class*=required]')))
      .map((n) => n.textContent).join(' ');
    labels[field.name] = text.replace(/[✱*]/g, '').replace(/\s+/g, ' ').trim();
  }
  return { templates, labels };
}

const readLeverScript = `(() => { const __name = (f) => f; return (${readLeverInPage.toString()})(); })()`;

/** Lever's own question data, by field name. Cards that don't parse are skipped and read from the page instead. */
function templateQuestions(templates: LeverPage['templates']): Map<string, Omit<FormQuestion, 'name'>> {
  const out = new Map<string, Omit<FormQuestion, 'name'>>();
  for (const t of templates) {
    const card = /^(cards\[[^\]]+\])\[baseTemplate\]$/.exec(t.name)?.[1];
    let parsed: z.infer<typeof cardSchema>;
    try {
      parsed = cardSchema.parse(JSON.parse(t.value));
    } catch {
      continue;
    }
    if (!card) continue;
    parsed.fields.forEach((f, i) => {
      const kind = kinds[f.type];
      if (!kind) return;
      out.set(`${card}[field${i}]`, {
        label: f.text.replace(/\s+/g, ' ').trim(), kind, required: f.required ?? false, options: (f.options ?? []).map((o) => o.text),
      });
    });
  }
  return out;
}

/**
 * On a Lever form, Lever's card templates decide each card question's label, kind, required and options, and
 * its .application-label names the standard fields. The page still decides which questions are there.
 */
export async function withLeverQuestions(page: Page, questions: FormQuestion[]): Promise<FormQuestion[]> {
  const lever = await page.evaluate<LeverPage>(readLeverScript);
  if (lever.templates.length === 0 && Object.keys(lever.labels).length === 0) return questions;
  const fromTemplates = templateQuestions(lever.templates);
  return questions.map((q) => {
    const t = fromTemplates.get(q.name);
    if (t) return { ...q, ...t, required: t.required || q.required };
    const label = lever.labels[q.name];
    return label ? { ...q, label } : q;
  });
}
