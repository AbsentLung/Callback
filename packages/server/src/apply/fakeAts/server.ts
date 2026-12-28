import { randomUUID } from 'node:crypto';
import Fastify, { type FastifyInstance, type FastifyReply } from 'fastify';
import { z } from 'zod';
import { type Field, type Variant, isVariant, stepsFor, widgetKinds } from './forms.js';
import {
  postingKinds, renderCaptchaWidget, renderDone, renderLogin, renderPosting, renderErrorWithDescription, renderSomethingWrong, renderStep, type PostingKind,
} from './render.js';
import { postedName } from './widgets.js';

export type FakeSubmission = {
  variant: Variant;
  answers: Record<string, string>;
  resumeFileName: string;
  // '' when none was attached.
  coverLetterFileName: string;
};

type Session = { variant: Variant; nextStep: number; values: Map<string, string> };

// What the final Submit shows once the application is recorded. Real sites sometimes take it and then show
// something that proves nothing, which Apply must report as unclear.
export const afterSubmits = ['confirmation', 'blank', 'serverError', 'somethingWrong', 'errorWithDescription', 'stall'] as const;
export type AfterSubmit = (typeof afterSubmits)[number];
type Behavior = { afterSubmit: AfterSubmit };

export type FakeAts = {
  url: string;
  submissions: FakeSubmission[];
  applyUrl(variant: Variant): string;
  postingUrl(kind: PostingKind): string;
  // Tests set this; it stays until changed.
  afterSubmit: AfterSubmit;
  close(): Promise<void>;
};

const stepParams = z.object({ variant: z.string(), step: z.coerce.number().int().min(0) });

// Fastify has no form parser built in; Node's Request can parse both encodings.
function addFormParsers(app: FastifyInstance): void {
  app.addContentTypeParser(
    ['multipart/form-data', 'application/x-www-form-urlencoded'],
    { parseAs: 'buffer' },
    (req, body, done) => {
      new Request('http://form.local', {
        method: 'POST', headers: { 'content-type': req.headers['content-type'] ?? '' },
        body: typeof body === 'string' ? body : new Uint8Array(body),
      }).formData().then((form) => done(null, form), (err: Error) => done(err));
    },
  );
}

function fieldError(f: Field, entry: FormDataEntryValue | null): string | null {
  if (f.kind === 'file') {
    return f.required && !(entry instanceof File && entry.size > 0) ? `${f.label} is required` : null;
  }
  const value = typeof entry === 'string' ? entry.trim() : '';
  if (!value) return f.required ? `${f.label} is required` : null;
  if (f.options && !f.options.includes(value)) return `${f.label}: pick one of the options`;
  return null;
}

function afterSubmit(reply: FastifyReply, what: AfterSubmit): FastifyReply | Promise<never> {
  switch (what) {
    case 'confirmation': return reply.redirect('/done', 303);
    case 'blank': return html(reply, '');
    case 'serverError': return reply.code(500).type('text/plain').send('Internal Server Error');
    case 'somethingWrong': return html(reply, renderSomethingWrong());
    case 'errorWithDescription': return html(reply, renderErrorWithDescription());
    // Never answers, as when the connection drops after the site got the form.
    case 'stall': return new Promise<never>(() => undefined);
  }
}

function html(reply: FastifyReply, body: string, status = 200): FastifyReply {
  return reply.code(status).type('text/html; charset=utf-8').send(body);
}

export function buildFakeAts(submissions: FakeSubmission[], behavior: Behavior = { afterSubmit: 'confirmation' }): FastifyInstance {
  const app = Fastify();
  const sessions = new Map<string, Session>();
  addFormParsers(app);

  function show(reply: FastifyReply, s: Session, id: string, errors: string[] = [], status = 200) {
    const steps = stepsFor(s.variant);
    const step = steps[s.nextStep];
    if (!step) return html(reply, renderDone());
    return html(reply, renderStep({
      variant: s.variant, stepIndex: s.nextStep, isLast: s.nextStep === steps.length - 1,
      step, sessionId: id, values: s.values, errors,
    }), status);
  }

  app.get<{ Params: { variant: string } }>('/jobs/:variant/apply', (req, reply) => {
    const { variant } = req.params;
    if (!isVariant(variant)) return reply.code(404).send();
    if (variant === 'login') return reply.redirect('/login');
    const id = randomUUID();
    const s: Session = { variant, nextStep: 0, values: new Map() };
    sessions.set(id, s);
    return show(reply, s, id);
  });

  app.get<{ Querystring: { session?: string } }>('/jobs/:variant/apply/:step', (req, reply) => {
    const s = sessions.get(req.query.session ?? '');
    return s ? show(reply, s, req.query.session ?? '') : reply.code(404).send();
  });

  app.post('/jobs/:variant/apply/:step', (req, reply) => {
    const { variant, step } = stepParams.parse(req.params);
    if (!(req.body instanceof FormData)) return reply.code(400).send();
    const form = req.body;
    const id = String(form.get('session') ?? '');
    const s = sessions.get(id);
    if (!s || s.variant !== variant || s.nextStep !== step) return reply.code(400).send('Bad session or step');

    const steps = stepsFor(s.variant);
    const fields = steps[step]?.fields ?? [];
    for (const f of fields) {
      const entry = form.get(widgetKinds.includes(f.kind) ? postedName(f) : f.name);
      if (entry instanceof File) {
        if (entry.size > 0) s.values.set(f.name, entry.name);
      } else s.values.set(f.name, (entry ?? '').trim());
    }
    const errors = fields.map((f) => fieldError(f, form.get(widgetKinds.includes(f.kind) ? postedName(f) : f.name)))
      .filter((e) => e !== null);
    const isLast = step === steps.length - 1;
    if (isLast && s.variant === 'captcha' && form.get('captchaToken') !== 'human') {
      errors.push('Please complete the CAPTCHA');
    }
    if (errors.length) return show(reply, s, id, errors, 422);

    s.nextStep += 1;
    if (!isLast) return reply.redirect(`/jobs/${variant}/apply/${s.nextStep}?session=${id}`, 303);
    const { resume = '', coverLetter = '', ...answers } = Object.fromEntries(s.values);
    submissions.push({ variant: s.variant, answers, resumeFileName: resume, coverLetterFileName: coverLetter });
    sessions.delete(id);
    return afterSubmit(reply, behavior.afterSubmit);
  });

  app.get<{ Params: { kind: string } }>('/postings/:kind', (req, reply) => {
    const kind = postingKinds.find((k) => k === req.params.kind);
    return kind ? html(reply, renderPosting(kind)) : reply.code(404).send();
  });
  app.get('/captcha', (_req, reply) => html(reply, renderCaptchaWidget()));
  app.get('/login', (_req, reply) => html(reply, renderLogin()));
  app.get('/done', (_req, reply) => html(reply, renderDone()));
  return app;
}

export async function startFakeAts(port = 0): Promise<FakeAts> {
  const submissions: FakeSubmission[] = [];
  const behavior: Behavior = { afterSubmit: 'confirmation' };
  const app = buildFakeAts(submissions, behavior);
  const url = await app.listen({ host: '127.0.0.1', port });
  return {
    url,
    submissions,
    applyUrl: (variant) => `${url}/jobs/${variant}/apply`,
    postingUrl: (kind) => `${url}/postings/${kind}`,
    get afterSubmit() { return behavior.afterSubmit; },
    set afterSubmit(what) { behavior.afterSubmit = what; },
    // A stalled reply never ends, so don't wait for it.
    close: () => { app.server.closeAllConnections(); return app.close(); },
  };
}
