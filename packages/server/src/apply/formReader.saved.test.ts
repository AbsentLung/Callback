import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { AtsName } from './ats/trim.js';
import { useFakeAts } from './fakeAts/testHarness.js';
import { fillScreen } from './formFiller.js';
import { type FormQuestion, readScreen } from './formReader.js';

const { h } = useFakeAts();
const fixtures = fileURLToPath(new URL('./ats/fixtures/', import.meta.url));

// The committed, trimmed pages: no ATS JavaScript, so this checks the reader on their markup.
async function read(ats: AtsName) {
  const page = await h.browser.newPage();
  await page.setContent(await readFile(`${fixtures}${ats}.form.html`, 'utf8'));
  return { page, screen: await readScreen(page) };
}
const brief = (qs: FormQuestion[]) => qs.map((q) => `${q.kind}${q.required ? '*' : ''} ${q.name}`);

describe('reading saved ATS pages', () => {
  it('Ashby: finds the form with no <form> tag and reads its autocomplete and Yes/No buttons', async () => {
    const { page, screen } = await read('ashby');
    expect(brief(screen.questions)).toEqual(expect.arrayContaining([
      'text* _systemfield_name', 'text* _systemfield_email', 'file* _systemfield_resume', 'text* a71789ee-91e1-4845-b3fd-98dbfd3f401e',
    ]));
    expect(screen.questions.find((q) => q.name === '_systemfield_location'))
      .toMatchObject({ kind: 'combobox', label: 'Where do you plan on working from (for payroll tax purposes)?' });
    expect(screen.questions.find((q) => q.name === '09a2da81-3465-49de-9678-080a26ca8cb1'))
      .toMatchObject({ kind: 'choice', options: ['Yes', 'No'], label: expect.stringContaining('Are you based in London') });
    // The hidden checkbox under each Yes/No group is plumbing, not a question.
    expect(screen.questions.filter((q) => q.name.startsWith('09a2da81'))).toHaveLength(1);
    expect(screen.blocker).toBeNull();
    expect(screen.isFinal).toBe(true);
    await page.close();
  });

  it('Greenhouse: keys fields by id, reads aria-required and its react-select dropdowns', async () => {
    const { page, screen } = await read('greenhouse');
    expect(brief(screen.questions)).toEqual(expect.arrayContaining([
      'text* first_name', 'text* last_name', 'text* email', 'file resume', 'textarea* question_39315140002', 'text question_39315132002',
    ]));
    expect(brief(screen.questions)).toEqual(expect.arrayContaining([
      'combobox* question_39315134002', 'combobox* question_39315135002', 'combobox gender',
    ]));
    expect(screen.questions.find((q) => q.name === 'question_39315135002')?.label).toBe('Are you located in the UK?');
    expect(screen.blocker).toBeNull();
    await page.close();
  });

  it('Greenhouse: uploads the resume to the input labelled "Attach" and fills fields with no name', async () => {
    const { page, screen } = await read('greenhouse');
    const unfilled = await fillScreen(page, screen.questions, new Map([['first_name', 'Joey'], ['email', 'joey@example.com']]), h.resumePath);
    expect(unfilled.map((q) => q.name)).not.toContain('resume');
    expect(unfilled.map((q) => q.name)).toContain('cover_letter');
    expect(await page.locator('#first_name').inputValue()).toBe('Joey');
    expect(await page.locator('#resume').evaluate((el: HTMLInputElement) => el.files?.[0]?.name)).toMatch(/^callback-test-resume-\d+\.pdf$/);
    await page.close();
  });

  it('Lever: reads its native form without a blocker', async () => {
    const { page, screen } = await read('lever');
    expect(brief(screen.questions)).toEqual(expect.arrayContaining(['text* name', 'text* email', 'text* location', 'file resume']));
    expect(screen.blocker).toBeNull();
    expect(screen.isFinal).toBe(true);
    await page.close();
  });
});
