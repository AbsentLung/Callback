import type { Page } from 'playwright';
import { guardAttestation } from './attestations.js';
import type { Ctx } from './context.js';
import type { DraftAnswer } from './coreClient.js';
import { type FormQuestion, type Screen, readScreen } from './formReader.js';
import { loadComboboxOptions } from './widgetFiller.js';

export const maxScreens = 25;
export const advanceWaitMs = 10_000;
const pollMs = 200;

/** Polls until the screen changes (or, with stopOnErrors, shows errors). Null if it never does. */
export async function waitForScreen(page: Page, from: string, timeoutMs: number, stopOnErrors: boolean) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline && !page.isClosed()) {
    // Reads fail while the page is mid-navigation; just try again.
    const screen = await readScreen(page).catch(() => null);
    if (screen && (screen.fingerprint !== from || (stopOnErrors && screen.errors.length > 0))) return screen;
    await new Promise((r) => setTimeout(r, pollMs));
  }
  return null;
}

/** Drafts for every non-file question, keyed by field name. */
export async function draftFor(ctx: Ctx, questions: FormQuestion[]): Promise<Map<string, DraftAnswer>> {
  const askable = questions.filter((q) => q.kind !== 'file');
  if (askable.length === 0) return new Map();
  // Core can only draft a valid dropdown answer if it sees the choices.
  await loadComboboxOptions(ctx.page, askable);
  const drafts = await ctx.core.draftAnswers(ctx.applicationId, askable.map((q) => ({
    question: q.label, required: q.required, ...(q.options.length ? { options: q.options } : {}),
  })));
  return new Map(askable.flatMap((q, i) => {
    const d = drafts[i];
    return d ? [[q.name, guardAttestation(q, d)] as const] : [];
  }));
}

/** Required questions with a null draft: Core couldn't answer them, so they need the user ("Needs you"). */
export function needsYou(questions: FormQuestion[], drafts: ReadonlyMap<string, DraftAnswer>): FormQuestion[] {
  return questions.filter((q) => q.required && q.kind !== 'file' && (drafts.get(q.name)?.answer ?? null) === null);
}

export function needsYouMessage(questions: FormQuestion[]): string {
  return `Needs you: ${questions.map((q) => q.label).join('; ')}`;
}

// A null draft (Core couldn't answer) is left blank for the user to fill in.
export function answersOf(drafts: ReadonlyMap<string, DraftAnswer>): Map<string, string> {
  return new Map([...drafts].flatMap(([name, d]) => (d.answer === null ? [] : [[name, d.answer] as const])));
}

export async function clickButton(page: Page, name: RegExp): Promise<void> {
  // The reader marks the form area, which may have no <form> tag.
  await page.locator('[data-callback-form]').getByRole('button', { name }).first().click();
}

export const nextButton = /next|continue/i;
export const submitButton = /submit|send application/i;

export function isConfirmation(screen: Screen): boolean {
  return screen.questions.length === 0 && !screen.blocker && screen.errors.length === 0;
}
