import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { useFakeAts } from '../fakeAts/testHarness.js';
import { readScreen } from '../formReader.js';
import { setAtsFields } from './fields.js';
import { greenhouseFields, greenhouseQuestionsUrl, loadGreenhouseFields } from './greenhouse.js';

const { h } = useFakeAts();
const fixtures = fileURLToPath(new URL('./fixtures/', import.meta.url));
const savedQuestions = async (): Promise<unknown> => JSON.parse(await readFile(`${fixtures}greenhouse.questions.json`, 'utf8'));

async function greenhousePage(withApi: boolean) {
  const context = await h.browser.newContext();
  const page = await context.newPage();
  await page.setContent(await readFile(`${fixtures}greenhouse.form.html`, 'utf8'));
  if (withApi) setAtsFields(context, greenhouseFields(await savedQuestions()));
  return { context, questions: (await readScreen(page)).questions };
}

describe('Greenhouse questions from its job board API (saved page and reply)', () => {
  it("takes required, labels and dropdown options from Greenhouse's questions, joined by input id", async () => {
    const before = await greenhousePage(false);
    const after = await greenhousePage(true);
    const q = (list: typeof after.questions, name: string) => list.find((x) => x.name === name);
    expect(q(before.questions, 'resume')).toMatchObject({ label: 'Attach', required: false });
    expect(q(after.questions, 'resume')).toMatchObject({ label: 'Resume/CV', required: true });
    expect(q(after.questions, 'cover_letter')).toMatchObject({ label: 'Cover Letter', required: false });
    expect(q(after.questions, 'question_39315135002')).toMatchObject({ kind: 'combobox', required: true, options: ['Yes', 'No'] });
    // The page still decides which questions there are.
    expect(after.questions.map((x) => x.name)).toEqual(before.questions.map((x) => x.name));
    await before.context.close();
    await after.context.close();
  });
});

describe('loadGreenhouseFields', () => {
  it("asks Greenhouse's public API once, for this board and job", async () => {
    const urls: string[] = [];
    const fields = await loadGreenhouseFields({ getJson: async (url) => { urls.push(url); return savedQuestions(); } }, 'gitlab', '8190215002');
    expect(urls).toEqual(['https://boards-api.greenhouse.io/v1/boards/gitlab/jobs/8190215002?questions=true']);
    expect(fields?.get('first_name')).toEqual({ label: 'First Name', required: true, options: [] });
  });

  it('gives null when the request fails or the reply is a shape we do not know, so the page is read alone', async () => {
    expect(await loadGreenhouseFields({ getJson: async () => { throw new Error('HTTP 404'); } }, 'acme', '1')).toBeNull();
    expect(await loadGreenhouseFields({ getJson: async () => ({ questions: 'none' }) }, 'acme', '1')).toBeNull();
  });

  it('escapes the board and job in the URL', () => {
    expect(greenhouseQuestionsUrl('a/b', '1?x')).toBe('https://boards-api.greenhouse.io/v1/boards/a%2Fb/jobs/1%3Fx?questions=true');
  });
});
