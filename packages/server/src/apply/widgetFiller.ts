import type { Locator, Page } from 'playwright';
import type { FormQuestion } from './formReader.js';
import { matchOption } from './options.js';

const listWaitMs = 2_000;
const pollMs = 100;

// The reader marks each custom widget with its question key.
const widget = (page: Page, q: FormQuestion) => page.locator(`[data-callback-q="${q.name.replace(/["\\]/g, '\\$&')}"]`);

/** The listbox this combobox owns: aria-controls (Ashby) or react-select's id scheme (Greenhouse), never any other. */
async function ownListbox(page: Page, input: Locator, timeoutMs: number): Promise<Locator | null> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const id = await input.evaluate((el) => {
      const ids = [el.getAttribute('aria-controls'), el.id ? `react-select-${el.id}-listbox` : null];
      return ids.find((i) => i && document.getElementById(i)?.querySelector('[role=option]')) ?? null;
    });
    if (id) return page.locator(`[id="${id.replace(/["\\]/g, '\\$&')}"]`);
    await new Promise((r) => setTimeout(r, pollMs));
  }
  return null;
}

async function optionTexts(list: Locator): Promise<string[]> {
  return (await list.getByRole('option').allTextContents()).map((t) => t.replace(/\s+/g, ' ').trim());
}

/** Opens each dropdown once to list its options for drafting. An autocomplete lists nothing until typed into. */
export async function loadComboboxOptions(page: Page, questions: FormQuestion[]): Promise<void> {
  for (const q of questions) {
    if (q.kind !== 'combobox' || q.options.length) continue;
    const input = widget(page, q);
    await input.click();
    const list = await ownListbox(page, input, 1_000);
    if (list) q.options = await optionTexts(list);
    await input.press('Escape');
    await input.evaluate((el: HTMLElement) => el.blur());
  }
}

// An autocomplete's results are fuller than the answer ("New York City" → "New York City, New York, United States").
function startsWithOne(texts: string[], wanted: string): string | undefined {
  const w = wanted.toLowerCase();
  const hits = texts.filter((t) => t.toLowerCase().startsWith(`${w},`) || t.toLowerCase() === w);
  return hits.length === 1 ? hits[0] : undefined;
}

/** Types the answer, picks the matching option from its own listbox, and checks the control now shows it. */
export async function fillCombobox(page: Page, q: FormQuestion, answer: string): Promise<boolean> {
  const wanted = q.options.length ? matchOption(q.options, answer) : answer.trim();
  if (!wanted) return false;
  const input = widget(page, q);
  await input.click();
  await input.fill(wanted);
  const list = await ownListbox(page, input, listWaitMs);
  const texts = list ? await optionTexts(list) : [];
  const pick = texts.find((t) => t.toLowerCase() === wanted.toLowerCase()) ?? startsWithOne(texts, wanted);
  if (!list || !pick) {
    await input.press('Escape');
    await input.fill('');
    return false;
  }
  await list.getByRole('option', { name: pick, exact: true }).first().click();
  return input.evaluate((el: HTMLInputElement, text) => {
    if (el.value === text) return true;
    // react-select clears the input and shows the pick next to it.
    let box: HTMLElement | null = el;
    for (let i = 0; i < 4 && box; i++) box = box.parentElement;
    return !!box?.textContent?.includes(text);
  }, pick);
}

/** Presses the button whose text is the answer and checks it stayed pressed. */
export async function fillChoice(page: Page, q: FormQuestion, answer: string): Promise<boolean> {
  const option = matchOption(q.options, answer);
  if (!option) return false;
  const button = widget(page, q).getByRole('button', { name: option, exact: true });
  await button.click();
  return (await button.getAttribute('aria-pressed')) === 'true';
}
