import type { Locator, Page } from 'playwright';
import type { FormQuestion } from './formReader.js';
import { matchOption } from './options.js';
import { fillChoice, fillCombobox } from './widgetFiller.js';

export { matchOption } from './options.js';

// The reader marks the form area and keys a field by name, or by id when it has none.
function byName(page: Page, name: string): Locator {
  const n = name.replace(/["\\]/g, '\\$&');
  return page.locator(`[data-callback-form] [name="${n}"]:not([type=hidden]), [data-callback-form] [id="${n}"]:not([name])`);
}

function checkboxState(answer: string): boolean | null {
  if (/^(yes|true|checked|i agree|agree)$/i.test(answer.trim())) return true;
  if (/^(no|false|unchecked)$/i.test(answer.trim())) return false;
  return null;
}

// A file field gets the resume or, when the user attached one, the cover letter; nothing else is uploaded.
type Attachments = { resume: string; coverLetter: string | null };

async function fillOne(page: Page, q: FormQuestion, answer: string, files: Attachments): Promise<boolean> {
  if (q.kind === 'combobox') return answer.trim() ? fillCombobox(page, q, answer) : false;
  if (q.kind === 'choice') return fillChoice(page, q, answer);
  const field = byName(page, q.name);
  switch (q.kind) {
    case 'file': {
      // Greenhouse labels its file inputs "Attach"; the id says which one is which.
      const what = `${q.label} ${q.name}`;
      const path = /cover/i.test(what) ? files.coverLetter : /resume|\bcv\b/i.test(what) ? files.resume : null;
      if (!path) return false;
      await field.setInputFiles(path);
      return true;
    }
    case 'select': {
      const option = matchOption(q.options, answer);
      if (option) await field.selectOption({ label: option });
      return option !== null;
    }
    case 'radio': {
      const option = matchOption(q.options, answer);
      if (option) await field.and(page.locator(`[value="${option.replace(/["\\]/g, '\\$&')}"]`)).check();
      return option !== null;
    }
    case 'checkboxes': {
      // Core drafts one answer per question, so one box gets ticked.
      const option = matchOption(q.options, answer);
      if (option) await field.and(page.locator(`[value="${option.replace(/["\\]/g, '\\$&')}"]`)).check();
      return option !== null;
    }
    case 'checkbox': {
      const state = checkboxState(answer);
      if (state !== null) await field.setChecked(state);
      return state !== null;
    }
    default:
      if (!answer.trim()) return false;
      await field.fill(answer);
      return true;
  }
}

/** Fills what it can and returns the questions it could not answer. */
export async function fillScreen(
  page: Page,
  questions: FormQuestion[],
  answers: ReadonlyMap<string, string>,
  resumePath: string,
  coverLetterPath: string | null = null,
): Promise<FormQuestion[]> {
  const unfilled: FormQuestion[] = [];
  const files = { resume: resumePath, coverLetter: coverLetterPath };
  for (const q of questions) {
    const filled = await fillOne(page, q, answers.get(q.name) ?? '', files);
    if (!filled) unfilled.push(q);
  }
  return unfilled;
}
