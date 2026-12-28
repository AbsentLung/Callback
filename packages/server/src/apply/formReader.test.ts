import { describe, expect, it } from 'vitest';
import { useFakeAts } from './fakeAts/testHarness.js';
import { readScreen } from './formReader.js';

const { h, openStep } = useFakeAts();

describe('readScreen', () => {
  it('reads every field on the first screen with label, kind and required', async () => {
    const page = await openStep('standard', 0);
    const screen = await readScreen(page);
    expect(screen.questions).toEqual([
      { name: 'firstName', label: 'First name', kind: 'text', required: true, options: [] },
      { name: 'lastName', label: 'Last name', kind: 'text', required: true, options: [] },
      { name: 'email', label: 'Email', kind: 'text', required: true, options: [] },
      { name: 'phone', label: 'Phone', kind: 'text', required: false, options: [] },
      { name: 'resume', label: 'Resume', kind: 'file', required: true, options: [] },
      { name: 'coverLetter', label: 'Cover letter', kind: 'file', required: false, options: [] },
    ]);
    expect(screen).toMatchObject({ blocker: null, isFinal: false, errors: [] });
    await page.close();
  });

  it('reads select options, radio groups and the final Submit screen', async () => {
    const page = await openStep('standard', 1);
    const { questions } = await readScreen(page);
    expect(questions.find((q) => q.name === 'years')?.options).toEqual(['0-2', '3-5', '6-9', '10+']);
    expect(questions.find((q) => q.name === 'authorized')).toMatchObject({
      label: 'Are you authorized to work in the US?', kind: 'radio', options: ['Yes', 'No'],
    });
    await page.close();

    const last = await openStep('standard', 2);
    expect(await readScreen(last)).toMatchObject({ isFinal: true, blocker: null });
    await last.close();
  });

  it('flags a CAPTCHA, a login wall and an unsupported control', async () => {
    const captcha = await openStep('captcha', 2);
    expect((await readScreen(captcha)).blocker).toBe('captcha');
    await captcha.close();

    const login = await h.browser.newPage();
    await login.goto(h.ats.applyUrl('login'));
    expect((await readScreen(login)).blocker).toBe('login');
    await login.close();

    const custom = await openStep('unsupported', 1);
    expect((await readScreen(custom)).blocker).toBe('unsupported');
    await custom.close();
  });

  it('reports server-side errors and keeps the same fingerprint', async () => {
    const page = await openStep('standard', 0);
    const before = await readScreen(page);
    // Skip browser validation to see the server's own error page.
    await page.locator('[data-callback-form]').evaluate((f: HTMLFormElement) => { f.noValidate = true; });
    await page.getByRole('button', { name: 'Next' }).click();
    await page.getByRole('alert').waitFor();
    const after = await readScreen(page);
    expect(after.errors).toContain('First name is required');
    expect(after.fingerprint).toBe(before.fingerprint);
    await page.close();
  });

  it('picks the application over the page\'s search and newsletter forms, with or without a <form> tag', async () => {
    for (const variant of ['standard', 'noForm'] as const) {
      const page = await openStep(variant, 0);
      const screen = await readScreen(page);
      expect(screen.questions.map((q) => q.name), variant).toEqual(['firstName', 'lastName', 'email', 'phone', 'resume', 'coverLetter']);
      expect(screen.isFinal, variant).toBe(false);
      expect(await page.locator('[data-callback-form]').count(), variant).toBe(1);
      expect(await page.locator('[data-callback-form] #nl-email').count(), variant).toBe(0);
      await page.close();
    }
  });

  it('clears an earlier screen\'s marks before marking the new form area', async () => {
    const page = await h.browser.newPage();
    // A single-page app: the first form stays in the DOM, shrunk, after the next screen appears.
    await page.setContent(`<form id="one"><label for="a">A</label><input id="a" name="a"><label for="b">B</label>
      <input id="b" name="b" role="combobox"><button>Next</button></form>`);
    await readScreen(page);
    expect(await page.locator('#one[data-callback-form]').count()).toBe(1);
    await page.evaluate(() => {
      document.getElementById('b')?.remove();
      document.body.insertAdjacentHTML('beforeend', `<form id="two"><label for="c">C</label><input id="c" name="c">
        <label for="d">D</label><input id="d" name="d"><button>Submit</button></form>`);
    });
    const screen = await readScreen(page);
    expect(screen.questions.map((q) => q.name)).toEqual(['c', 'd']);
    expect(await page.locator('[data-callback-form]').evaluateAll((els) => els.map((e) => e.id))).toEqual(['two']);
    expect(await page.locator('[data-callback-q]').count()).toBe(0);
    await page.close();
  });
});
