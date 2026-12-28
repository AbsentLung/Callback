import type { Field, Step, Variant } from './forms.js';
import { autocompleteHtml, decoyOptionsHtml, reactSelectHtml, yesNoHtml } from './widgets.js';

export type StepView = {
  variant: Variant;
  stepIndex: number;
  isLast: boolean;
  step: Step;
  sessionId: string;
  values: ReadonlyMap<string, string>;
  errors: readonly string[];
};

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

// Site chrome a careers page often has: a search box up top and a newsletter signup below, each its own <form>.
const siteSearch = '<header><form role="search" action="/search"><input type="search" name="q" aria-label="Search jobs">'
  + '<button type="submit">Search</button></form></header>';
const newsletter = '<footer><form action="/newsletter" method="post"><label for="nl-email">Get job alerts</label>'
  + '<input type="email" id="nl-email" name="newsletterEmail"><button type="submit">Submit</button></form></footer>';

// Wording a real posting has that also reads like a confirmation: it's there before Submit, so it proves nothing.
const jobDescription = '<section class="about"><p>Thank you for your interest in Acme.</p>'
  + '<p>Your application is complete when you click Submit.</p></section>';

export function page(title: string, body: string, chrome = false): string {
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(title)}</title></head>`
    + `<body>${chrome ? siteSearch : ''}<main>${body}</main>${chrome ? newsletter : ''}</body></html>`;
}

function fieldHtml(f: Field, value: string): string {
  const id = `f-${f.name}`;
  const req = f.required ? ' required' : '';
  const label = `<label for="${id}">${esc(f.label)}${f.required ? ' *' : ''}</label>`;
  switch (f.kind) {
    case 'textarea':
      return `${label}<textarea id="${id}" name="${f.name}"${req}>${esc(value)}</textarea>`;
    case 'select': {
      const opts = (f.options ?? []).map((o) =>
        `<option${o === value ? ' selected' : ''}>${esc(o)}</option>`).join('');
      return `${label}<select id="${id}" name="${f.name}"${req}><option value="">Select…</option>${opts}</select>`;
    }
    case 'radio': {
      const opts = (f.options ?? []).map((o, i) =>
        `<label><input type="radio" id="${id}-${i}" name="${f.name}" value="${esc(o)}"`
        + `${o === value ? ' checked' : ''}${req}> ${esc(o)}</label>`).join('');
      return `<fieldset><legend>${esc(f.label)}${f.required ? ' *' : ''}</legend>${opts}</fieldset>`;
    }
    case 'checkbox':
      return `<label><input type="checkbox" id="${id}" name="${f.name}" value="yes"`
        + `${value ? ' checked' : ''}${req}> ${esc(f.label)}</label>`;
    case 'custom': {
      const opts = (f.options ?? []).map((o) =>
        `<div role="option" data-value="${esc(o)}">${esc(o)}</div>`).join('');
      return `<span id="${id}-label">${esc(f.label)} *</span>`
        + `<div role="listbox" aria-required="true" aria-labelledby="${id}-label" data-for="${f.name}">${opts}</div>`
        + `<input type="hidden" name="${f.name}" value="${esc(value)}">`
        + `<script>document.querySelectorAll('[data-for="${f.name}"] [role=option]').forEach(o =>`
        + ` o.addEventListener('click', () => { document.querySelector('input[name="${f.name}"]').value = o.dataset.value; }));</script>`;
    }
    case 'reactSelect':
      return reactSelectHtml(f, value);
    case 'autocomplete':
      return autocompleteHtml(f, value);
    case 'yesNo':
      return yesNoHtml(f, value);
    default:
      return `${label}<input type="${f.kind}" id="${id}" name="${f.name}" value="${esc(value)}"${req}>`;
  }
}

// The widget only stands in for a real CAPTCHA: a human clicks it; Apply must hand off.
function captchaHtml(): string {
  return `<iframe title="reCAPTCHA" src="/captcha" width="300" height="80"></iframe>`
    + `<input type="hidden" name="captchaToken" value="">`
    + `<script>addEventListener('message', (e) => {`
    + ` if (e.data && e.data.captchaToken) document.querySelector('input[name=captchaToken]').value = e.data.captchaToken; });</script>`;
}

// Like Greenhouse: an id instead of a name, aria-required instead of required. Radios keep their group name.
function noFormFieldHtml(f: Field, value: string): string {
  return fieldHtml(f, value)
    .replace(new RegExp(` id="f-${f.name}" name="${f.name}"`, 'g'), ` id="${f.name}"`)
    .replace(`for="f-${f.name}"`, `for="${f.name}"`)
    .replace(/ required(?=[ >])/g, ' aria-required="true"');
}

// Like Ashby: no <form>; the button collects the fields itself and posts them with fetch.
function noFormScript(action: string): string {
  return `<script>document.getElementById('go').addEventListener('click', async () => {`
    + ` const root = document.querySelector('.application'); const body = new FormData();`
    + ` body.append('session', root.dataset.session);`
    + ` for (const el of root.querySelectorAll('input, select, textarea')) { const key = el.name || el.id;`
    + ` if ((el.type === 'radio' || el.type === 'checkbox') && !el.checked) continue;`
    + ` if (el.type === 'file') { if (el.files[0]) body.append(key, el.files[0]); } else body.append(key, el.value); }`
    + ` const res = await fetch('${action}', { method: 'POST', body });`
    + ` if (res.redirected) { location.href = res.url; return; }`
    + ` document.open(); document.write(await res.text()); document.close(); });</script>`;
}

export function renderStep(v: StepView): string {
  const errors = v.errors.length
    ? `<ul role="alert">${v.errors.map((e) => `<li>${esc(e)}</li>`).join('')}</ul>` : '';
  const render = v.variant === 'noForm' ? noFormFieldHtml : fieldHtml;
  const fields = v.step.fields
    .map((f) => `<div class="field">${render(f, v.values.get(f.name) ?? '')}</div>`).join('');
  const captcha = v.isLast && v.variant === 'captcha' ? captchaHtml() : '';
  const decoy = v.variant === 'widgets' ? decoyOptionsHtml : '';
  const button = v.isLast ? 'Submit application' : 'Next';
  const action = `/jobs/${v.variant}/apply/${v.stepIndex}`;
  if (v.variant === 'noForm') {
    return page(v.step.title, `<h1>${esc(v.step.title)}</h1>${errors}`
      + `<div class="application" data-session="${esc(v.sessionId)}">${fields}`
      + `<button type="button" id="go">${button}</button></div>${noFormScript(action)}${jobDescription}`, true);
  }
  return page(v.step.title, `<h1>${esc(v.step.title)}</h1>${errors}`
    + `<form method="post" action="/jobs/${v.variant}/apply/${v.stepIndex}" enctype="multipart/form-data">`
    + `<input type="hidden" name="session" value="${esc(v.sessionId)}">`
    + `${fields}${captcha}<button type="submit">${button}</button></form>${decoy}${jobDescription}`, true);
}

export function renderCaptchaWidget(): string {
  return page('reCAPTCHA', `<button type="button" onclick="parent.postMessage({ captchaToken: 'human' }, '*')">`
    + `I'm not a robot</button>`);
}

export function renderLogin(): string {
  return page('Sign in', `<h1>Sign in to continue</h1><form method="post" action="/login">`
    + `<label for="login-email">Email</label><input type="email" id="login-email" name="email">`
    + `<label for="login-password">Password</label><input type="password" id="login-password" name="password">`
    + `<button type="submit">Sign in</button></form>`);
}

export const postingKinds = ['link', 'button', 'external', 'chain', 'none'] as const;
export type PostingKind = (typeof postingKinds)[number];

const applyControl: Record<PostingKind, string> = {
  link: '<a href="/jobs/standard/apply">Apply</a>',
  button: `<button type="button" onclick="location.href='/jobs/standard/apply'">Apply now</button>`,
  external: '<a href="https://jobs.example.invalid/apply">Apply</a>',
  // Leads to another posting page, to prove Apply is clicked only once.
  chain: '<a href="/postings/link">Apply</a>',
  none: '',
};

/** A job description page; the form sits behind an Apply control (or nowhere). */
export function renderPosting(kind: PostingKind): string {
  return page('Senior Engineer', `<h1>Senior Engineer (${kind})</h1><p>We build things.</p>`
    + '<a href="/tips">Applying tips</a>' + applyControl[kind]);
}

// With the site's newsletter form, like a real careers page: Apply must not mistake it for the application.
export function renderDone(): string {
  return page('Application submitted', '<h1>Thanks! Your application was submitted.</h1>', true);
}

// The form is gone but the description, with its thank-you wording, stays: as an app-like careers page shows it.
export function renderErrorWithDescription(): string {
  return page('Error', `<h1>Something went wrong</h1>${jobDescription}`, true);
}

// Proves nothing: the application may or may not have been taken.
export function renderSomethingWrong(): string {
  return page('Error', '<h1>Something went wrong</h1><p>Please try again later.</p>', true);
}
