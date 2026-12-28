import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Browser, chromium } from 'playwright';
import { type FakeAts, startFakeAts } from './server.js';

let ats: FakeAts;
let browser: Browser;

beforeAll(async () => {
  ats = await startFakeAts();
  browser = await chromium.launch();
});
afterAll(async () => {
  await browser.close();
  await ats.close();
});

async function startSession(variant: 'standard' | 'captcha' | 'unsupported'): Promise<string> {
  const html = await (await fetch(ats.applyUrl(variant))).text();
  const id = /name="session" value="([^"]+)"/.exec(html)?.[1];
  if (!id) throw new Error('no session id');
  return id;
}

function post(variant: string, step: number, fields: Record<string, string | File>) {
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) form.set(k, v);
  return fetch(`${ats.url}/jobs/${variant}/apply/${step}`, { method: 'POST', body: form, redirect: 'manual' });
}

const resume = new File(['%PDF-1.4'], 'resume.pdf', { type: 'application/pdf' });
const contact = { firstName: 'Joey', lastName: 'B', email: 'joey@example.com', resume };
const questions = { whyUs: 'I like the product.', years: '6-9', authorized: 'Yes' };

describe('fake ATS server', () => {
  it('rejects a step with missing required fields', async () => {
    const session = await startSession('standard');
    const res = await post('standard', 0, { session, firstName: 'Joey' });
    expect(res.status).toBe(422);
    const html = await res.text();
    expect(html).toContain('Email is required');
    expect(html).toContain('Resume is required');
  });

  it('rejects an option that is not in the list', async () => {
    const session = await startSession('standard');
    await post('standard', 0, { session, ...contact });
    const res = await post('standard', 1, { session, ...questions, years: '42' });
    expect(res.status).toBe(422);
  });

  it('refuses to skip ahead', async () => {
    const session = await startSession('standard');
    expect((await post('standard', 1, { session, ...questions })).status).toBe(400);
  });

  it('records a submission after the last step', async () => {
    const before = ats.submissions.length;
    const session = await startSession('standard');
    expect((await post('standard', 0, { session, ...contact })).status).toBe(303);
    expect((await post('standard', 1, { session, ...questions })).status).toBe(303);
    const res = await post('standard', 2, { session, consent: 'yes' });
    expect(res.headers.get('location')).toBe('/done');
    expect(ats.submissions.slice(before)).toEqual([{
      variant: 'standard',
      resumeFileName: 'resume.pdf',
      coverLetterFileName: '',
      answers: expect.objectContaining({ email: 'joey@example.com', years: '6-9', consent: 'yes' }),
    }]);
  });

  it('will not submit the captcha variant without the human token', async () => {
    const before = ats.submissions.length;
    const session = await startSession('captcha');
    await post('captcha', 0, { session, ...contact });
    await post('captcha', 1, { session, ...questions });
    const res = await post('captcha', 2, { session, consent: 'yes' });
    expect(res.status).toBe(422);
    expect(await res.text()).toContain('Please complete the CAPTCHA');
    expect(ats.submissions.length).toBe(before);
  });

  it('requires the custom picker in the unsupported variant', async () => {
    const session = await startSession('unsupported');
    await post('unsupported', 0, { session, ...contact });
    const res = await post('unsupported', 1, { session, ...questions });
    expect(await res.text()).toContain('Earliest start date is required');
  });

  it('sends the login variant to a sign-in page', async () => {
    const res = await fetch(ats.applyUrl('login'));
    expect(res.url).toBe(`${ats.url}/login`);
    expect(await res.text()).toContain('type="password"');
  });
});

describe('fake ATS in a browser', () => {
  it('blocks Next while required fields are empty, then submits when filled', async () => {
    const before = ats.submissions.length;
    const page = await browser.newPage();
    await page.goto(ats.applyUrl('standard'));
    await page.getByRole('button', { name: 'Next' }).click();
    expect(await page.getByRole('heading').textContent()).toBe('Your details');

    await page.getByLabel('First name').fill('Joey');
    await page.getByLabel('Last name').fill('B');
    await page.getByLabel('Email').fill('joey@example.com');
    await page.getByLabel('Resume').setInputFiles({ name: 'resume.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF') });
    await page.getByRole('button', { name: 'Next' }).click();
    await page.getByLabel('Why do you want to work here?').fill('I like the product.');
    await page.getByLabel('Years of professional experience').selectOption('3-5');
    await page.getByRole('radio', { name: 'Yes' }).check();
    await page.getByRole('button', { name: 'Next' }).click();
    await page.getByLabel('I agree to the privacy policy').check();
    await page.getByRole('button', { name: 'Submit application' }).click();
    await page.waitForURL('**/done');
    expect(ats.submissions.length).toBe(before + 1);
    await page.close();
  });
});
