import { basename } from 'node:path';
import { describe, expect, it } from 'vitest';
import { contactAnswers, questionAnswers, useFakeAts } from './fakeAts/testHarness.js';
import { fillScreen, matchOption } from './formFiller.js';
import { readScreen } from './formReader.js';

const { h, openStep } = useFakeAts();

describe('matchOption', () => {
  it('matches case-insensitively and ignores surrounding space', () => {
    expect(matchOption(['Yes', 'No'], ' yes ')).toBe('Yes');
    expect(matchOption(['0-2', '3-5'], 'five')).toBeNull();
  });
});

describe('fillScreen', () => {
  it('fills text, file, select and radio fields so Next goes through', async () => {
    const page = await openStep('standard', 0);
    const first = await readScreen(page);
    const unfilled = await fillScreen(page, first.questions, new Map(Object.entries(contactAnswers)), h.resumePath);
    // No cover letter for this attempt, so its optional field stays empty.
    expect(unfilled.map((q) => q.name)).toEqual(['phone', 'coverLetter']);
    await page.getByRole('button', { name: 'Next' }).click();
    await page.getByRole('heading', { name: 'A few questions' }).waitFor();

    const second = await readScreen(page);
    await fillScreen(page, second.questions, new Map(Object.entries(questionAnswers)), h.resumePath);
    expect(await page.getByLabel('Years of professional experience').inputValue()).toBe('6-9');
    expect(await page.getByRole('radio', { name: 'Yes' }).isChecked()).toBe(true);
    await page.close();
  });

  it('uploads the cover letter to its own field and never the resume there', async () => {
    const page = await openStep('standard', 0);
    const { questions } = await readScreen(page);
    const files = (await fillScreen(page, questions, new Map(), h.resumePath, h.coverLetterPath)).filter((q) => q.kind === 'file');
    expect(files).toEqual([]);
    const picked = (name: string) => page.locator(`input[name="${name}"]`).evaluate((el) => (el as HTMLInputElement).files?.[0]?.name);
    expect(await picked('resume')).toBe(basename(h.resumePath));
    expect(await picked('coverLetter')).toBe(basename(h.coverLetterPath));
    await page.close();
  });

  it('returns options it could not match and checks a checkbox on yes', async () => {
    const page = await openStep('standard', 1);
    const { questions } = await readScreen(page);
    const unfilled = await fillScreen(page, questions, new Map([['years', 'about five'], ['authorized', 'No']]), h.resumePath);
    expect(unfilled.map((q) => q.name)).toEqual(['whyUs', 'years', 'referral']);
    await page.close();

    const last = await openStep('standard', 2);
    const final = await readScreen(last);
    await fillScreen(last, final.questions, new Map([['consent', 'Yes']]), h.resumePath);
    expect(await last.getByLabel('I agree to the privacy policy').isChecked()).toBe(true);
    await last.close();
  });
});
