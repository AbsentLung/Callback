import type { Locator, Page } from 'playwright';
import type { ApplyOutcome, Ctx } from './context.js';
import { readScreen } from './formReader.js';
import { advanceWaitMs, waitForScreen } from './screens.js';

const applyName = /^\s*apply(\s+(now|here|online|for\s+this\s+(job|role|position)))?\s*$/i;
const unsupported: ApplyOutcome = { outcome: 'handoff', handoff: 'unsupported' };

// Approximates the registrable domain (last two labels), so boards.x.com and jobs.x.com match.
export function sameSite(a: URL, b: URL): boolean {
  const site = (u: URL) => u.hostname.split('.').slice(-2).join('.');
  return (a.protocol === 'https:' || a.protocol === 'http:') && a.protocol === b.protocol && site(a) === site(b);
}

/** The first visible Apply link or button that stays on this site; links resolve to their URL. */
async function findApplyControl(page: Page): Promise<{ click: Locator } | { goto: string } | null> {
  const here = new URL(page.url());
  const candidates = page.getByRole('link', { name: applyName }).or(page.getByRole('button', { name: applyName }));
  for (const el of await candidates.all()) {
    if (!(await el.isVisible())) continue;
    const href = await el.getAttribute('href');
    if (href === null) return { click: el };
    const target = new URL(href, here);
    if (sameSite(target, here)) return { goto: target.href };
  }
  return null;
}

/**
 * Job pages often hide the form behind an Apply control: follow one, once, on the same site.
 * Null means the form (or a sign-in wall) is on screen now.
 */
export async function openForm(ctx: Ctx): Promise<ApplyOutcome | null> {
  const first = await readScreen(ctx.page);
  if (first.questions.length > 0 || first.blocker) return null;

  const control = await findApplyControl(ctx.page);
  if (!control) return unsupported;
  await ctx.report('opening', 'Clicking Apply on the job page');
  if ('goto' in control) await ctx.page.goto(control.goto);
  else await control.click.click();

  const next = await waitForScreen(ctx.page, first.fingerprint, advanceWaitMs, false);
  return next && (next.questions.length > 0 || next.blocker) ? null : unsupported;
}
