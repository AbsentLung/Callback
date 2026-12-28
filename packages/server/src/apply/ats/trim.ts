import type { Browser } from 'playwright';

export type AtsName = 'greenhouse' | 'lever' | 'ashby';

// Long option lists (countries, universities) are cut to keep fixtures small; tests only need a few.
export const maxOptions = 40;

// Runs inside the page (JavaScript off), so it must not reference anything outside itself.
function trimInPage(max: number): string | null {
  const submit = [...document.querySelectorAll('button, input[type=submit]')]
    .find((b) => /submit/i.test(b.textContent ?? (b as HTMLInputElement).value ?? ''));
  const firstField = document.querySelector('form input, [data-field-path] input, [data-field-path] textarea');
  let root: Element | null = document.querySelector('form');
  if (!root && submit && firstField) {
    // No <form> tag (Ashby): the smallest element holding both the fields and Submit.
    root = firstField.parentElement;
    while (root && !root.contains(submit)) root = root.parentElement;
  }
  if (!root) return null;

  const drop = [
    'script', 'style', 'link', 'noscript', 'iframe', 'svg', 'img', 'object', 'embed',
    '[class*=captcha]', '[id*=captcha]', '[name*=captcha]',
  ];
  for (const el of root.querySelectorAll(drop.join(','))) el.remove();
  // Hidden inputs carry session values (account ids, referrers, storage ids); Lever's question templates stay.
  for (const el of root.querySelectorAll<HTMLInputElement>('input[type=hidden]')) {
    if (!el.name.endsWith('[baseTemplate]')) el.remove();
  }
  for (const list of root.querySelectorAll('select, [role=listbox], ul')) {
    [...list.children].slice(max).forEach((c) => c.remove());
  }
  // Lever's card templates: keep only what describes the questions (they also carry ids, a secret, editors).
  const pick = (o: Record<string, unknown>, keys: string[]) => Object.fromEntries(keys.filter((k) => k in o).map((k) => [k, o[k]]));
  for (const el of root.querySelectorAll<HTMLInputElement>('input[name$="[baseTemplate]"]')) {
    const card = JSON.parse(el.value) as Record<string, unknown> & { fields?: Record<string, unknown>[] };
    const fields = (card.fields ?? []).map((f) => {
      const kept = pick(f, ['type', 'text', 'description', 'required', 'id', 'prompt', 'options']);
      if (Array.isArray(kept.options)) kept.options = kept.options.slice(0, max);
      return kept;
    });
    el.setAttribute('value', JSON.stringify({ ...pick(card, ['id', 'text', 'type']), fields }));
  }
  for (const el of [root, ...root.querySelectorAll('*')]) {
    for (const a of [...el.attributes]) {
      if (/^(on|style$|nonce$|integrity$|data-sitekey$|data-callback$|srcset$)/i.test(a.name)) el.removeAttribute(a.name);
    }
  }
  return root.outerHTML;
}

/** The application form from a rendered page, with scripts, captcha widgets, styles and session values removed. */
export async function trimForm(browser: Browser, html: string): Promise<string> {
  const context = await browser.newContext({ javaScriptEnabled: false, offline: true });
  try {
    const page = await context.newPage();
    await page.setContent(html, { waitUntil: 'domcontentloaded' });
    // tsx (esbuild keepNames) wraps nested functions in __name(), which the page doesn't have.
    const form = await page.evaluate(`(() => { const __name = (f) => f; return (${trimInPage.toString()})(${maxOptions}); })()`);
    if (typeof form !== 'string') throw new Error('No application form found on the page');
    return form;
  } finally {
    await context.close();
  }
}

/** Greenhouse's job + questions API response, without the job description or account metadata. */
export function trimGreenhouseQuestions(body: Record<string, unknown>): Record<string, unknown> {
  const keep = ['id', 'title', 'questions', 'location_questions', 'compliance', 'demographic_questions', 'data_compliance'];
  const out = Object.fromEntries(keep.filter((k) => k in body).map((k) => [k, body[k]]));
  const questions = (out.questions ?? []) as { fields?: { values?: unknown[] }[] }[];
  for (const q of questions) for (const f of q.fields ?? []) if (f.values) f.values = f.values.slice(0, maxOptions);
  return out;
}

/** Ashby's ApiJobPosting response, cut down to the application form and its surveys (EEO). */
export function trimAshbyPosting(body: { data?: { jobPosting?: Record<string, unknown> } }): Record<string, unknown> {
  const posting = body.data?.jobPosting;
  if (!posting) throw new Error('ApiJobPosting response has no jobPosting');
  const keep = ['id', 'title', 'applicationForm', 'surveyForms'];
  return { data: { jobPosting: Object.fromEntries(keep.filter((k) => k in posting).map((k) => [k, posting[k]])) } };
}
