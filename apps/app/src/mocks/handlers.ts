import {
  resolveApplicationSchema,
  applicationsQuerySchema,
  applyRequestSchema,
  approveApplicationSchema,
  patchApplicationDraftSchema,
  type ApplicationDetail,
  type ApplicationDraft,
  type ApplicationListItem,
  patchMatchSchema,
  type ApplicationsPage,
  type Match,
  type MatchesPage,
} from '@callback/shared';
import { http, HttpResponse } from 'msw/http';
import { API_URL } from '../api/client';
import { application, db, draftsFor, type MockApplication, type MockDraft } from './db';
import { pushEnded, pushStep } from './progress';
import { answerHandlers } from './answerHandlers';
import { profileHandlers } from './profileHandlers';
import { searchProfileHandlers } from './searchProfileHandlers';
import { watchedCompanyHandlers } from './watchedCompanyHandlers';

function toMatch({ searchProfileId: _p, summary: _s, ...m }: (typeof db.matches)[number]): Match {
  return m;
}

function findMatch(id: string | readonly string[] | undefined) {
  return db.matches.find((m) => m.id === Number(id));
}

function toListItem(a: MockApplication): ApplicationListItem {
  const { id, title, companyName, mode, status, handoff, error, appliedAt, location, salaryMin, salaryMax } = a;
  const unansweredDrafts = db.drafts.filter((d) => d.applicationId === id && d.answer === null && d.required).length;
  return { id, title, companyName, mode, status, handoff, error, appliedAt, location, salaryMin, salaryMax, unansweredDrafts };
}

// Core counts by companyId; the mock has only names. Window is the user's cap window back from now.
function capUsed(a: MockApplication): number {
  const since = Date.now() - db.me.companyCapDays * 86_400_000;
  return db.applications.filter(
    (o) => o.companyName === a.companyName && o.appliedAt !== null && Date.parse(o.appliedAt) >= since,
  ).length;
}

function toDraft({ applicationId: _a, ...draft }: MockDraft): ApplicationDraft {
  return draft;
}

const notFound = () => HttpResponse.json({ error: 'Not found' }, { status: 404 });

export const handlers = [
  http.get(`${API_URL}/me`, () => HttpResponse.json(db.me)),

  http.get(`${API_URL}/applications`, ({ request }) => {
    const query = applicationsQuerySchema.parse(Object.fromEntries(new URL(request.url).searchParams));
    const needsYou = db.applications.filter((a) => a.appliedAt === null && a.dismissedAt === null);
    const applied = db.applications
      .filter((a) => a.appliedAt !== null)
      .sort((a, b) => (b.appliedAt ?? '').localeCompare(a.appliedAt ?? ''));
    const q = query.q?.toLowerCase();
    const found = (query.tab === 'needsYou' ? needsYou : applied).filter(
      (a) => !q || a.title.toLowerCase().includes(q) || a.companyName.toLowerCase().includes(q),
    );
    // Cursor is an offset in the mock; Core's is opaque.
    const start = Number(query.cursor ?? 0);
    const end = start + query.limit;
    const body: ApplicationsPage = {
      items: found.slice(start, end).map(toListItem),
      nextCursor: end < found.length ? String(end) : null,
      counts: { needsYou: needsYou.length, applied: applied.length },
    };
    return HttpResponse.json(body);
  }),

  http.get(`${API_URL}/applications/:id`, ({ params }) => {
    const app = db.applications.find((a) => a.id === Number(params.id));
    if (!app) return notFound();
    const drafts = app.appliedAt === null ? db.drafts.filter((d) => d.applicationId === app.id) : [];
    // The extra dismissedAt key is harmless: the client's schema strips unknown keys.
    const detail: ApplicationDetail = { ...app, ...toListItem(app), capUsed: capUsed(app), drafts: drafts.map(toDraft) };
    return HttpResponse.json(detail);
  }),

  http.put(`${API_URL}/applications/:id/cover-letter`, async ({ params, request }) => {
    const app = db.applications.find((a) => a.id === Number(params.id));
    if (!app) return notFound();
    // React Native's FormData type has no get(), so check the raw multipart body.
    const body = await request.text();
    if (!/name="file"; filename="/.test(body)) return HttpResponse.json({ error: 'Attach a file' }, { status: 400 });
    app.hasCoverLetter = true;
    return new HttpResponse(null, { status: 204 });
  }),

  http.patch(`${API_URL}/applications/:id/drafts/:draftId`, async ({ params, request }) => {
    const app = db.applications.find((a) => a.id === Number(params.id));
    const draft = db.drafts.find((d) => d.applicationId === app?.id && d.id === Number(params.draftId));
    if (!app || !draft) return notFound();
    if (app.appliedAt !== null) return HttpResponse.json({ error: 'Already submitted' }, { status: 409 });
    const body = patchApplicationDraftSchema.safeParse(await request.json());
    if (!body.success) return HttpResponse.json({ error: 'Invalid request', issues: body.error.issues }, { status: 400 });
    if (body.data.answer !== undefined) draft.answer = body.data.answer.trim() || null;
    if (body.data.saveToBank !== undefined) draft.saveToBank = body.data.saveToBank;
    return HttpResponse.json(toDraft(draft));
  }),

  // Approved answers become what is sent; Apply's second pass is mocked as one "submitting" step.
  http.post(`${API_URL}/applications/:id/approve`, async ({ params, request }) => {
    const app = db.applications.find((a) => a.id === Number(params.id));
    if (!app) return notFound();
    const body = approveApplicationSchema.safeParse(await request.json());
    if (!body.success) return HttpResponse.json({ error: 'Invalid request', issues: body.error.issues }, { status: 400 });
    // Like Core: a blank required answer is refused.
    const blank = db.drafts.filter((d) => d.applicationId === app.id).filter((d, i) => d.required && !body.data.answers[i]?.answer);
    if (blank.length > 0) return HttpResponse.json({ error: `Answer the required questions: ${blank.map((d) => d.question).join(', ')}` }, { status: 400 });
    app.answers = body.data.answers.map((a, i) => ({ id: i + 1, question: a.question, answer: a.answer }));
    app.handoff = null;
    app.status = 'running';
    pushStep(app.id, 'submitting', 'Submitting your application');
    return HttpResponse.json(toListItem(app), { status: 202 });
  }),

  // The mock has no running state, so only the cap can refuse a retry.
  http.post(`${API_URL}/applications/:id/retry`, ({ params }) => {
    const app = db.applications.find((a) => a.id === Number(params.id));
    if (!app) return notFound();
    if (db.cappedCompanies.includes(app.companyName)) {
      return HttpResponse.json({ error: `${app.companyName}: 3 of 3 applications in the last 90 days` }, { status: 409 });
    }
    // Like Core, a retry is a new attempt with its own id. Assumed: the old one leaves Needs you.
    const next: MockApplication = { ...app, id: Math.max(...db.applications.map((a) => a.id)) + 1, handoff: null, answers: [], status: 'running', error: null };
    app.dismissedAt = new Date().toISOString();
    db.applications.push(next);
    pushStep(next.id, 'opening', 'Opening the form');
    return HttpResponse.json(toListItem(next), { status: 202 });
  }),

  // Like Core: "It didn't" clears the handoff and keeps the attempt ended, with the reason in error.
  http.post(`${API_URL}/applications/:id/resolve`, async ({ params, request }) => {
    const app = db.applications.find((a) => a.id === Number(params.id));
    if (!app) return notFound();
    if (app.handoff !== 'unclear') return HttpResponse.json({ error: 'Nothing to settle' }, { status: 409 });
    const body = resolveApplicationSchema.safeParse(await request.json());
    if (!body.success) return HttpResponse.json({ error: 'Invalid request', issues: body.error.issues }, { status: 400 });
    app.handoff = null;
    app.status = 'stopped';
    if (body.data.submitted) app.appliedAt = new Date().toISOString();
    else app.error = 'You checked and it didn’t go through.';
    return HttpResponse.json(toListItem(app));
  }),

  http.post(`${API_URL}/applications/:id/dismiss`, ({ params }) => {
    const app = db.applications.find((a) => a.id === Number(params.id));
    if (!app) return notFound();
    app.dismissedAt = new Date().toISOString();
    pushEnded(app.id);
    return new HttpResponse(null, { status: 204 });
  }),

  http.post(`${API_URL}/applications/:id/cancel`, ({ params }) => {
    const id = Number(params.id);
    const app = db.applications.find((a) => a.id === id);
    if (!app) return notFound();
    db.applications = db.applications.filter((a) => a.id !== id);
    db.drafts = db.drafts.filter((d) => d.applicationId !== id);
    pushEnded(id);
    const m = findMatch(String(app.matchId));
    if (m) m.state = 'new';
    return new HttpResponse(null, { status: 204 });
  }),

  ...searchProfileHandlers,
  ...profileHandlers,
  ...watchedCompanyHandlers,
  ...answerHandlers,

  http.post(`${API_URL}/search-profiles/:id/refresh`, () => new HttpResponse(null, { status: 202 })),

  http.get(`${API_URL}/search-profiles/:id/matches`, ({ params, request }) => {
    const query = new URL(request.url).searchParams;
    const state = query.get('state') ?? 'new';
    // The mock's cursor is just an offset into the ranked list.
    const offset = Number(query.get('cursor') ?? 0);
    const limit = Number(query.get('limit') ?? 25);
    const mine = db.matches.filter((m) => m.searchProfileId === Number(params.id));
    const count = (s: Match['state']) => mine.filter((m) => m.state === s).length;
    const ranked = mine.filter((m) => m.state === state).sort((a, b) => b.score - a.score);
    const body: MatchesPage = {
      items: ranked.slice(offset, offset + limit).map(toMatch),
      nextCursor: offset + limit < ranked.length ? String(offset + limit) : null,
      counts: { new: count('new'), saved: count('saved'), skipped: count('skipped'), applied: count('applied') },
    };
    return HttpResponse.json(body);
  }),

  http.get(`${API_URL}/matches/:id`, ({ params }) => {
    const m = findMatch(params.id);
    if (!m) return notFound();
    return HttpResponse.json({ ...toMatch(m), job: { ...m.job, summary: m.summary } });
  }),

  http.patch(`${API_URL}/matches/:id`, async ({ params, request }) => {
    const m = findMatch(params.id);
    if (!m) return notFound();
    const body = patchMatchSchema.safeParse(await request.json());
    if (!body.success) return HttpResponse.json({ error: 'Invalid request', issues: body.error.issues }, { status: 400 });
    if (body.data.vote !== undefined) m.vote = body.data.vote;
    if (body.data.state) m.state = body.data.state;
    return HttpResponse.json(toMatch(m));
  }),

  // Like Core: the job is skipped in every profile, but applied matches keep their state.
  http.post(`${API_URL}/matches/:id/not-interested`, ({ params }) => {
    const m = findMatch(params.id);
    if (!m) return notFound();
    for (const other of db.matches) {
      if (other.job.id === m.job.id && other.state !== 'applied') other.state = 'skipped';
    }
    return new HttpResponse(null, { status: 204 });
  }),

  http.post(`${API_URL}/matches/:id/apply`, async ({ params, request }) => {
    const m = findMatch(params.id);
    if (!m) return notFound();
    const company = m.job.company.name;
    if (db.cappedCompanies.includes(company)) {
      return HttpResponse.json(
        { error: `${company}: 3 of 3 applications in the last 90 days` },
        { status: 409 },
      );
    }
    const { mode } = applyRequestSchema.parse(await request.json());
    const created = application(db.applications.length + 1, company, m.job.title, mode ?? db.me.defaultMode, null, null, {
      matchId: m.id,
      url: m.job.url,
      workSetup: m.job.workSetup,
      salaryMin: m.job.salaryMin,
      salaryMax: m.job.salaryMax,
      location: m.job.locations[0]?.name ?? null,
      summary: m.summary,
      status: 'waitingForReview',
    });
    db.applications.push(created);
    db.drafts.push(...draftsFor(created.id, company));
    m.state = 'applied';
    return HttpResponse.json(toListItem(created), { status: 201 });
  }),
];
