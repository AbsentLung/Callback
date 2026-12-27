import {
  applyRequestSchema,
  patchMatchSchema,
  type ApplicationsPage,
  type Match,
  type MatchesPage,
} from '@callback/shared';
import { http, HttpResponse } from 'msw/http';
import { API_URL } from '../api/client';
import { db } from './db';

function toMatch({ searchProfileId: _p, summary: _s, ...m }: (typeof db.matches)[number]): Match {
  return m;
}

function findMatch(id: string | readonly string[] | undefined) {
  return db.matches.find((m) => m.id === Number(id));
}

const notFound = () => HttpResponse.json({ error: 'Not found' }, { status: 404 });

export const handlers = [
  http.get(`${API_URL}/me`, () => HttpResponse.json(db.me)),

  http.get(`${API_URL}/applications`, ({ request }) => {
    const tab = new URL(request.url).searchParams.get('tab') ?? 'applied';
    const needsYou = db.applications.filter((a) => a.appliedAt === null);
    const applied = db.applications
      .filter((a) => a.appliedAt !== null)
      .sort((a, b) => (b.appliedAt ?? '').localeCompare(a.appliedAt ?? ''));
    const body: ApplicationsPage = {
      items: tab === 'needsYou' ? needsYou : applied,
      nextCursor: null,
      counts: { needsYou: needsYou.length, applied: applied.length },
    };
    return HttpResponse.json(body);
  }),

  http.get(`${API_URL}/search-profiles`, () =>
    HttpResponse.json({ items: db.searchProfiles, nextCursor: null }),
  ),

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
    const application = {
      id: db.applications.length + 1,
      title: m.job.title,
      companyName: company,
      mode: mode ?? 'A',
      handoff: null,
      appliedAt: null,
    };
    db.applications.push(application);
    m.state = 'applied';
    return HttpResponse.json(application, { status: 201 });
  }),
];
