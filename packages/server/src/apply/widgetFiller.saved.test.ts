import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { type Browser, chromium, type Page } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { readScreen } from './formReader.js';
import { fillChoice, fillCombobox, loadComboboxOptions } from './widgetFiller.js';

// Optional and local only: replays the gitignored recordings (`npm run ats:record -w @callback/server`) offline,
// so the real Greenhouse and Ashby widgets run their own JavaScript. Any request not in the recording is aborted.
const recordings = fileURLToPath(new URL('./ats/recordings/', import.meta.url));
const har = (ats: string) => `${recordings}${ats}.har`;

let browser: Browser;
beforeAll(async () => { browser = await chromium.launch(); });
afterAll(() => browser?.close());

async function replay(ats: string, url: string): Promise<Page> {
  const context = await browser.newContext();
  await context.routeFromHAR(har(ats), { notFound: 'abort' });
  const page = await context.newPage();
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.locator('[role=combobox]').first().waitFor({ timeout: 15_000 });
  return page;
}

describe('real ATS widgets, replayed', () => {
  it.skipIf(!existsSync(har('greenhouse')))('Greenhouse react-select: lists its own options and picks one', async () => {
    const page = await replay('greenhouse', 'https://job-boards.greenhouse.io/gitlab/jobs/8955474002');
    const { questions } = await readScreen(page);
    const uk = questions.find((q) => q.name === 'question_39315135002');
    expect(uk).toMatchObject({ kind: 'combobox', required: true, label: 'Are you located in the UK?' });
    await loadComboboxOptions(page, [uk!]);
    // Not the phone-country options that are always on the page.
    expect(uk!.options).toEqual(['Yes', 'No']);
    expect(await fillCombobox(page, uk!, 'No')).toBe(true);
    expect(await page.locator('.select__single-value').filter({ hasText: /^No$/ }).count()).toBe(1);
    await page.context().close();
  });

  it.skipIf(!existsSync(har('ashby')))('Ashby Yes/No: presses the answer', async () => {
    const page = await replay('ashby', 'https://jobs.ashbyhq.com/ramp/a6f959cb-1076-40d5-bfd1-7293cc77826b/application');
    const { questions } = await readScreen(page);
    const london = questions.find((q) => q.name === '09a2da81-3465-49de-9678-080a26ca8cb1');
    expect(london).toMatchObject({ kind: 'choice', options: ['Yes', 'No'] });
    expect(await fillChoice(page, london!, 'Yes')).toBe(true);
    await page.context().close();
  });
});
