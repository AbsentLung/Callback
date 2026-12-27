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
    await page.locator('form').evaluate((f: HTMLFormElement) => { f.noValidate = true; });
    await page.getByRole('button', { name: 'Next' }).click();
    await page.getByRole('alert').waitFor();
    const after = await readScreen(page);
    expect(after.errors).toContain('First name is required');
    expect(after.fingerprint).toBe(before.fingerprint);
    await page.close();
  });
});
