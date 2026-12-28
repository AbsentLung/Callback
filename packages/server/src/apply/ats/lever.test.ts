import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { guardAttestation, isAttestation } from '../attestations.js';
import { useFakeAts } from '../fakeAts/testHarness.js';
import { fillScreen } from '../formFiller.js';
import { readScreen } from '../formReader.js';

const { h } = useFakeAts();
const fixture = fileURLToPath(new URL('./fixtures/lever.form.html', import.meta.url));
const card = (id: string, i = 0) => `cards[${id}][field${i}]`;
const workAuth = card('1c719ca9-5069-4afe-9e82-39ca420e0edb');
const languages = card('a69a985a-eae9-4c14-90fb-b5a4b891523e');
const referral = card('a6197d84-549e-4a91-8bb0-6af972510013');
const notetaker = card('73796cde-fc01-4758-9002-c85155f3503d');

async function lever() {
  const page = await h.browser.newPage();
  await page.setContent(await readFile(fixture, 'utf8'));
  return { page, screen: await readScreen(page) };
}

describe('Lever questions from its card templates (saved page)', () => {
  it('takes labels, kinds, required and options from the templates, and clean labels for standard fields', async () => {
    const { page, screen } = await lever();
    const q = (name: string) => screen.questions.find((x) => x.name === name);
    expect(q(workAuth)).toEqual({
      name: workAuth, kind: 'radio', required: true, options: ['Yes', 'No'],
      label: 'Are you legally authorized to work in the country for which you are applying?',
    });
    expect(q(languages)).toMatchObject({ kind: 'checkboxes', required: true, label: 'Language Skill(s) (Check all that apply)' });
    expect(q(languages)?.options.slice(0, 2)).toEqual(['English (ENG)', 'Spanish (SPA)']);
    expect(q(referral)).toMatchObject({ kind: 'select', required: true, label: 'Please tell us how you heard about this opportunity.' });
    expect(q('name')?.label).toBe('Full name');
    expect(q('location')).toMatchObject({ label: 'Current location', required: true });
    // Card questions no longer read with empty labels.
    expect(screen.questions.filter((x) => !x.label)).toEqual([]);
    await page.close();
  });

  it('fills a radio, a pick-several group, a select and text by the template options', async () => {
    const { page, screen } = await lever();
    const referralOption = screen.questions.find((x) => x.name === referral)?.options[2] ?? '';
    const unfilled = await fillScreen(page, screen.questions, new Map([
      [workAuth, 'Yes'], [languages, 'Spanish (SPA)'], [referral, referralOption], ['name', 'Joey B'],
    ]), h.resumePath);
    const filled = screen.questions.filter((x) => !unfilled.includes(x)).map((x) => x.name);
    expect(filled).toEqual(expect.arrayContaining([workAuth, languages, referral, 'name', 'resume']));
    expect(await page.locator(`[name="${workAuth}"][value="Yes"]`).isChecked()).toBe(true);
    expect(await page.locator(`[name="${languages}"]:checked`).evaluateAll((els) => els.map((e) => (e as HTMLInputElement).value)))
      .toEqual(['Spanish (SPA)']);
    expect(await page.locator(`[name="${referral}"]`).inputValue()).toBe(referralOption);
    await page.close();
  });

  it("treats the AI-notetaker consent question as an attestation: never answered from a generated draft", async () => {
    const { page, screen } = await lever();
    const q = screen.questions.find((x) => x.name === notetaker)!;
    expect(q.options).toEqual(['Yes, I consent', 'No, I do not consent']);
    expect(isAttestation(q)).toBe(true);
    expect(guardAttestation(q, { question: q.label, answer: 'Yes, I consent', source: 'llm', confidence: 'medium' }).answer).toBeNull();
    expect(isAttestation(screen.questions.find((x) => x.name === workAuth)!)).toBe(false);
    await page.close();
  });

  it('leaves non-Lever pages alone', async () => {
    const page = await h.browser.newPage();
    await page.setContent('<form><label for="a">Why us? *</label><input id="a" name="a" required><button>Submit</button></form>');
    expect((await readScreen(page)).questions).toEqual([{ name: 'a', label: 'Why us?', kind: 'text', required: true, options: [] }]);
    await page.close();
  });
});
