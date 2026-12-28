import type { Page } from 'playwright';
import { withAtsFields } from './ats/fields.js';
import { withLeverQuestions } from './ats/lever.js';

// combobox: a custom dropdown or autocomplete (options read by opening it); choice: a group of toggle buttons (Yes/No);
// checkboxes: a pick-several group sharing one name (Lever's multiple-select).
export type QuestionKind = 'text' | 'textarea' | 'select' | 'radio' | 'checkbox' | 'file' | 'combobox' | 'choice' | 'checkboxes';

export type FormQuestion = {
  name: string;
  label: string;
  kind: QuestionKind;
  required: boolean;
  options: string[];
};

export type Blocker = 'captcha' | 'login' | 'unsupported';

export type Screen = {
  questions: FormQuestion[];
  blocker: Blocker | null;
  // The only way forward is a Submit button, not Next.
  isFinal: boolean;
  errors: string[];
  // Heading plus field names, not the URL: a re-render after a failed POST changes the URL.
  fingerprint: string;
};

// Runs inside the page, so it must not reference anything outside itself.
function readInPage(): Omit<Screen, 'fingerprint'> & { heading: string } {
  const clean = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').replace(/\s*\*$/, '').trim();
  const visible = (el: Element) => (el as HTMLElement).checkVisibility?.() ?? true;

  function labelFor(el: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement): string {
    if (el.type === 'radio') return clean(el.closest('fieldset')?.querySelector('legend')?.textContent);
    if (el.id) {
      const byFor = document.querySelector(`label[for="${CSS.escape(el.id)}"]`);
      if (byFor) return clean(byFor.textContent);
    }
    const ids = el.getAttribute('aria-labelledby');
    if (ids) return clean(ids.split(' ').map((id) => document.getElementById(id)?.textContent).join(' '));
    return clean(el.getAttribute('aria-label') ?? el.closest('label')?.textContent);
  }

  function kindOf(el: Element): QuestionKind | null {
    if (el instanceof HTMLTextAreaElement) return 'textarea';
    if (el instanceof HTMLSelectElement) return 'select';
    if (!(el instanceof HTMLInputElement)) return null;
    if (['radio', 'checkbox', 'file'].includes(el.type)) return el.type as QuestionKind;
    if (['text', 'email', 'tel', 'url', 'number', ''].includes(el.type)) return 'text';
    return null;
  }

  const fieldSelector = 'input:not([type=hidden]), select, textarea';
  const actionText = (b: Element) => clean(b instanceof HTMLInputElement ? b.value : b.textContent);

  // The form area: <form> tags, else [role=form], else the nearest container of fields and the Submit/Next button.
  // Search boxes don't count, so a header search or a footer newsletter signup never outweighs the application.
  const fieldCount = (root: Element) => [...root.querySelectorAll('input:not([type=hidden]):not([type=search]), select, textarea')]
    .filter((el) => visible(el) || (el as HTMLInputElement).type === 'file').length;

  // Candidates: <form> tags, [role=form], and the nearest container of fields around each Submit/Next button
  // (Ashby has no <form>). The application is the one with the most fields; a <form> wins a tie.
  function formRoot(): Element | null {
    const containers = [...document.querySelectorAll('button, input[type=submit], [role=button]')]
      .filter((b) => visible(b) && /submit|next|continue/i.test(actionText(b)))
      .map((b) => {
        let root = b.parentElement;
        while (root && !root.querySelector(fieldSelector)) root = root.parentElement;
        return root;
      });
    const candidates = [...document.querySelectorAll('form, [role=form]'), ...containers]
      .filter((c): c is Element => !!c && fieldCount(c) > 0);
    let best: Element | null = null;
    for (const c of candidates) if (!best || fieldCount(c) > fieldCount(best)) best = c;
    return best;
  }

  // Custom widgets are read on their own below; native inputs inside them are their plumbing, not questions.
  const customSelector = '[role=combobox], [role=listbox], [role=group]:has(> [aria-pressed])';
  const root = formRoot();
  const roots = root ? [root] : [];
  const inRoots = (sel: string) => roots.flatMap((r) => [...r.querySelectorAll(sel)]).filter(visible);
  // Ashby's custom fields have neither name nor id; its field entry carries the path.
  const keyOf = (el: Element) => (el as HTMLInputElement).name || el.id || el.closest('[data-field-path]')?.getAttribute('data-field-path') || '';
  const labelByKey = (key: string) => clean(document.querySelector(`label[for="${CSS.escape(key)}"]`)?.textContent);
  // Marked so the filler finds fields in the same area, even with no <form> tag. Marks from an earlier screen
  // (a single-page app keeps its DOM) are cleared first, so only this screen's area and widgets carry one.
  for (const el of document.querySelectorAll('[data-callback-form]')) el.removeAttribute('data-callback-form');
  for (const el of document.querySelectorAll('[data-callback-q]')) el.removeAttribute('data-callback-q');
  for (const r of roots) r.setAttribute('data-callback-form', '');
  const required = (el: Element) => (el as HTMLInputElement).required || el.getAttribute('aria-required') === 'true';

  const byName = new Map<string, FormQuestion>();
  // Marked so the filler finds the widget again without knowing how this ATS names it.
  const addCustom = (el: Element, q: FormQuestion) => {
    if (!q.name || byName.has(q.name)) return;
    el.setAttribute('data-callback-q', q.name);
    byName.set(q.name, q);
  };
  for (const el of inRoots('input[role=combobox]') as HTMLInputElement[]) {
    const name = keyOf(el);
    addCustom(el, { name, label: labelFor(el) || labelByKey(name), kind: 'combobox', required: required(el), options: [] });
  }
  for (const group of inRoots('[role=group]:has(> [aria-pressed])')) {
    const name = keyOf(group.querySelector('input') ?? group);
    const options = [...group.querySelectorAll(':scope > [aria-pressed]')].map((b) => clean(b.textContent));
    addCustom(group, { name, label: labelByKey(name) || clean(group.getAttribute('aria-label')), kind: 'choice', required: required(group), options });
  }
  for (const el of roots.flatMap((r) => [...r.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>(
    'input, select, textarea',
  )])) {
    const kind = kindOf(el);
    // Greenhouse's inputs have an id but no name.
    const key = el.name || el.id;
    if (!kind || !key || (kind !== 'file' && !visible(el)) || el.closest(customSelector)) continue;
    const existing = byName.get(key);
    if (existing) {
      if (kind === 'radio') existing.options.push(el.value);
      existing.required ||= required(el);
      continue;
    }
    const options = el instanceof HTMLSelectElement
      ? [...el.options].filter((o) => o.value !== '').map((o) => clean(o.textContent))
      : kind === 'radio' ? [el.value] : [];
    byName.set(key, { name: key, label: labelFor(el), kind, required: required(el), options });
  }

  const captcha = [...document.querySelectorAll('iframe')]
    .some((f) => /captcha|turnstile/i.test(`${f.title} ${f.src}`));
  const login = [...document.querySelectorAll('input[type=password]')].some(visible);
  // Still unsupported: a required custom control, or a listbox no combobox owns (react-select names its menus).
  const owned = (l: Element) => l.id.startsWith('react-select-') || !!document.querySelector(`[aria-controls="${CSS.escape(l.id)}"]`);
  const custom = inRoots('[aria-required="true"]:not(input, select, textarea, [role=group]), [role=listbox]')
    .some((el) => !(el.getAttribute('role') === 'listbox' && owned(el)));
  const buttons = roots.flatMap((r) => [...r.querySelectorAll('button, input[type=submit], [role=button]')])
    .filter(visible)
    .map(actionText);

  return {
    questions: [...byName.values()],
    blocker: login ? 'login' : captcha ? 'captcha' : custom ? 'unsupported' : null,
    isFinal: buttons.some((b) => /submit|send application/i.test(b)) && !buttons.some((b) => /next|continue/i.test(b)),
    errors: [...document.querySelectorAll('[role=alert]')]
      .flatMap((a) => (a.querySelector('li') ? [...a.querySelectorAll('li')] : [a]))
      .map((e) => clean(e.textContent)).filter(Boolean),
    heading: clean(document.querySelector('h1, h2')?.textContent),
  };
}

// tsx (esbuild keepNames) wraps nested functions in __name(), which the page doesn't have.
const readInPageScript = `(() => { const __name = (f) => f; return (${readInPage.toString()})(); })()`;

export async function readScreen(page: Page): Promise<Screen> {
  const { heading, questions, ...screen } = await page.evaluate<ReturnType<typeof readInPage>>(readInPageScript);
  const names = questions.map((q) => q.name).join(',');
  // Lever's data is in its page; Ashby's and Greenhouse's were captured or fetched when the job page opened.
  const fromAts = withAtsFields(page, await withLeverQuestions(page, questions));
  return { ...screen, questions: fromAts, fingerprint: `${heading}|${names}` };
}
