import type { Page } from 'playwright';
import type { Blocker, Screen } from './formReader.js';
import { readScreen } from './formReader.js';

// Thank-you wording outside any form: a newsletter's "Thanks for subscribing" or a search box doesn't count.
const thanksWording = new RegExp([
  String.raw`\bthanks?(?: you)?\b[^.!?]{0,60}\b(?:appl|submi|interest in)`,
  String.raw`\bapplication (?:was |has been |is )?(?:received|submitted|sent|complete)`,
  String.raw`\bwe(?:'ve| have) received your application`,
  String.raw`\bsuccessfully (?:submitted|applied)`,
].join('|'), 'i');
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
function before<T>(deadline: number, work: Promise<T>): Promise<T | null> {
  work.catch(() => undefined);
  return Promise.race([work.catch(() => null), new Promise<null>((r) => setTimeout(() => r(null), Math.max(0, deadline - Date.now())))]);
}

async function pageText(page: Page): Promise<string> {
  return page.evaluate(() => {
    const body = document.body?.cloneNode(true) as HTMLElement | undefined;
    body?.querySelectorAll('form, [role=search], [role=form], script, style').forEach((el) => el.remove());
    return (body?.textContent ?? '').replace(/\s+/g, ' ');
  });
}

/** A positive sign that the site took the application. */
export async function showsConfirmation(page: Page): Promise<boolean> {
  if (confirmationUrls.some((re) => re.test(page.url()))) return true;
  return thanksWording.test(await pageText(page).catch(() => ''));
}

async function judge(page: Page, submitted: Screen, next: Screen): Promise<Verdict | null> {
  const ours = new Set(submitted.questions.map((q) => q.name));
  const formBack = next.questions.some((q) => ours.has(q.name));
  if (formBack && next.errors.length) return { kind: 'rejected', errors: next.errors };
  if (formBack && next.blocker) return { kind: 'blocked', blocker: next.blocker };
  if (!formBack && !next.errors.length && !next.blocker && (await showsConfirmation(page))) return { kind: 'confirmed' };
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
export async function afterSubmit(page: Page, submitted: Screen, timeoutMs: number): Promise<Verdict> {
  const deadline = Date.now() + timeoutMs;
  let last: Screen | null = null;
  while (Date.now() < deadline && !page.isClosed()) {
    // Reads fail while the page is mid-navigation; just try again.
    const next = await before(deadline, readScreen(page));
    if (next) {
      last = next;
      const verdict = await before(deadline, judge(page, submitted, next));
      if (verdict) return verdict;
    }
    await new Promise((r) => setTimeout(r, pollMs));
  }
  if (page.isClosed()) return { kind: 'unclear', reason: 'The browser closed after Submit' };
  return { kind: 'unclear', reason: unclearReason(submitted, last) };
}
