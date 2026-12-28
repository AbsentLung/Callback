import type { Page } from 'playwright';
import type { Blocker, Screen } from './formReader.js';
import { readScreen } from './formReader.js';

// Thank-you wording outside any form: a newsletter's "Thanks for subscribing" or a search box doesn't count.
const thanksWording = new RegExp([
  String.raw`\bthanks?(?: you)?\b[^.!?]{0,60}\b(?:appl|submi|interest in)`,
  String.raw`\bapplication (?:was |has been |is )?(?:received|submitted|sent|complete)`,
  String.raw`\bwe(?:'ve| have) received your application`,
  String.raw`\bsuccessfully (?:submitted|applied)`,
].join('|'), 'gi');
// The ATSs' own confirmation pages (from their public sites; never seen after a real Submit of ours).
const confirmationUrls = [/^https:\/\/[^/]*greenhouse\.io\/.+\/confirmation\b/, /^https:\/\/jobs\.lever\.co\/.+\/thanks\b/];

export type Verdict =
  | { kind: 'confirmed' }
  // The form came back with errors or a blocker: the site said no, so nothing was submitted.
  | { kind: 'rejected'; errors: string[] }
  | { kind: 'blocked'; blocker: Blocker }
  | { kind: 'unclear'; reason: string };

const pollMs = 200;

// Page reads wait for a pending navigation, which may never finish: give up on one at the deadline.
function byDeadline<T>(deadline: number, work: Promise<T>): Promise<T | null> {
  work.catch(() => undefined);
  return Promise.race([work.catch(() => null), new Promise<null>((r) => setTimeout(() => r(null), Math.max(0, deadline - Date.now())))]);
}

// withForms: before Submit, wording inside the form counts as already there too (a page may re-render it outside).
async function pageText(page: Page, withForms: boolean): Promise<string> {
  const text = await page.evaluate((keepForms) => {
    const body = document.body?.cloneNode(true) as HTMLElement | undefined;
    const drop = keepForms ? 'script, style' : 'form, [role=search], [role=form], script, style';
    body?.querySelectorAll(drop).forEach((el) => el.remove());
    return body?.textContent ?? '';
  }, withForms);
  return text.replace(/[\u2018\u2019\u02bc]/g, "'").replace(/\s+/g, ' ');
}

function phrases(text: string): Map<string, number> {
  const counts = new Map<string, number>();
  for (const m of text.matchAll(thanksWording)) {
    const phrase = m[0].toLowerCase();
    counts.set(phrase, (counts.get(phrase) ?? 0) + 1);
  }
  return counts;
}

/** What the page said just before Submit: a job description's "Thank you for your interest" proves nothing. */
export type PageBefore = { url: string; phrases: Map<string, number> };

export async function readPageBefore(page: Page): Promise<PageBefore> {
  return { url: page.url(), phrases: phrases(await pageText(page, true)) };
}

/** A positive sign that the site took the application: a confirmation URL or thank-you wording that is new. */
export async function showsConfirmation(page: Page, before: PageBefore): Promise<boolean> {
  if (page.url() !== before.url && confirmationUrls.some((re) => re.test(page.url()))) return true;
  const now = phrases(await pageText(page, false).catch(() => ''));
  return [...now].some(([phrase, count]) => count > (before.phrases.get(phrase) ?? 0));
}

async function judge(page: Page, submitted: Screen, next: Screen, before: PageBefore): Promise<Verdict | null> {
  const ours = new Set(submitted.questions.map((q) => q.name));
  const formBack = next.questions.some((q) => ours.has(q.name));
  if (formBack && next.errors.length) return { kind: 'rejected', errors: next.errors };
  if (formBack && next.blocker) return { kind: 'blocked', blocker: next.blocker };
  if (!formBack && !next.errors.length && !next.blocker && (await showsConfirmation(page, before))) return { kind: 'confirmed' };
  return null;
}

function unclearReason(submitted: Screen, last: Screen | null): string {
  if (!last) return "The page didn't load after Submit";
  if (last.fingerprint === submitted.fingerprint) return "The page didn't change after Submit";
  if (last.errors.length) return `The page showed an error after Submit: ${last.errors.join('; ')}`.slice(0, 2000);
  return 'No confirmation showed after Submit';
}

/**
 * What happened after Submit was clicked, read for up to timeoutMs: a page can clear the form and show its
 * thank-you a moment later. Anything short of a confirmation, a rejection or a blocker is unclear.
 */
export async function afterSubmit(page: Page, submitted: Screen, before: PageBefore, timeoutMs: number): Promise<Verdict> {
  const deadline = Date.now() + timeoutMs;
  let last: Screen | null = null;
  while (Date.now() < deadline && !page.isClosed()) {
    // Reads fail while the page is mid-navigation; just try again.
    const next = await byDeadline(deadline, readScreen(page));
    if (next) {
      last = next;
      const verdict = await byDeadline(deadline, judge(page, submitted, next, before));
      if (verdict) return verdict;
    }
    await new Promise((r) => setTimeout(r, pollMs));
  }
  if (page.isClosed()) return { kind: 'unclear', reason: 'The browser closed after Submit' };
  return { kind: 'unclear', reason: unclearReason(submitted, last) };
}
