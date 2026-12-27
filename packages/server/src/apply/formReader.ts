import type { Page } from 'playwright';

export type QuestionKind = 'text' | 'textarea' | 'select' | 'radio' | 'checkbox' | 'file';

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

  const byName = new Map<string, FormQuestion>();
  for (const el of document.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>(
    'form input, form select, form textarea',
  )) {
    const kind = kindOf(el);
    if (!kind || !el.name || (kind !== 'file' && !visible(el))) continue;
    const existing = byName.get(el.name);
    if (existing) {
      if (kind === 'radio') existing.options.push(el.value);
      existing.required ||= el.required;
      continue;
    }
    const options = el instanceof HTMLSelectElement
      ? [...el.options].filter((o) => o.value !== '').map((o) => clean(o.textContent))
      : kind === 'radio' ? [el.value] : [];
    byName.set(el.name, { name: el.name, label: labelFor(el), kind, required: el.required, options });
  }

  const captcha = [...document.querySelectorAll('iframe')]
    .some((f) => /captcha|turnstile/i.test(`${f.title} ${f.src}`));
  const login = [...document.querySelectorAll('input[type=password]')].some(visible);
  const custom = [...document.querySelectorAll('[aria-required="true"]:not(input, select, textarea)')]
    .some(visible);
  const buttons = [...document.querySelectorAll('form button, form input[type=submit]')]
    .filter(visible)
    .map((b) => clean(b instanceof HTMLInputElement ? b.value : b.textContent));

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
  const { heading, ...screen } = await page.evaluate<ReturnType<typeof readInPage>>(readInPageScript);
  const names = screen.questions.map((q) => q.name).join(',');
  return { ...screen, fingerprint: `${heading}|${names}` };
}
