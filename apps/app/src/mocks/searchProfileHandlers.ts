import {
  createSearchProfileSchema,
  parseExclusionsSchema,
  putSearchProfileSchema,
  type Exclusions,
  type NamedExclusions,
  type SearchProfileListItem,
  type SearchProfileView,
} from '@callback/shared';
import { http, HttpResponse } from 'msw/http';
import { API_URL } from '../api/client';
import { db } from './db';
import { picklists } from './picklists';

type Named = { id: number; name: string };

function byIds<T extends { id: number }>(list: T[], ids: number[], name: (item: T) => string): Named[] {
  return ids.flatMap((id) => {
    const item = list.find((i) => i.id === id);
    return item ? [{ id, name: name(item) }] : [];
  });
}

// Like Core: the PUT takes ids, the view shows names.
export function nameExclusions(e: Exclusions): NamedExclusions {
  const n = (i: { name: string }) => i.name;
  return {
    keywords: e.keywords,
    companies: byIds(picklists.companies, e.companyIds, n),
    skills: byIds(picklists.skills, e.skillIds, n),
    markets: byIds(picklists.markets, e.marketIds, n),
    companySizes: byIds(picklists.companySizes, e.companySizeIds, (s) => s.label),
    sources: byIds(picklists.sources, e.sourceIds, n),
  };
}

const toListItem = ({ jobTitles: _t, exclusions: _e, ...item }: SearchProfileView): SearchProfileListItem => item;
const invalid = (issues: unknown) => HttpResponse.json({ error: 'Invalid request', issues }, { status: 400 });
const notFound = () => HttpResponse.json({ error: 'Not found' }, { status: 404 });
const findProfile = (id: unknown) => db.searchProfiles.find((p) => p.id === Number(id));

function search<T extends { name: string }>(list: T[], request: Request): T[] {
  const q = (new URL(request.url).searchParams.get('q') ?? '').toLowerCase();
  return list.filter((item) => item.name.toLowerCase().includes(q));
}

// Stands in for the LLM: any picklist name in the text, and "over 1,000" means enterprise.
function fakeParse(text: string): NamedExclusions {
  const lower = text.toLowerCase();
  const found = (list: { id: number; name: string }[]) => list.filter((i) => lower.includes(i.name.toLowerCase()));
  const named = (list: { id: number; name: string }[]) => found(list).map(({ id, name }) => ({ id, name }));
  const enterprise = picklists.companySizes.filter((s) => s.maxEmployees === null);
  return {
    keywords: [],
    companies: named(picklists.companies),
    skills: named(picklists.skills),
    markets: named(picklists.markets),
    companySizes: /over 1,?000/.test(lower) ? enterprise.map((s) => ({ id: s.id, name: s.label })) : [],
    sources: named(picklists.sources),
  };
}

export const searchProfileHandlers = [
  http.get(`${API_URL}/search-profiles`, () => HttpResponse.json(db.searchProfiles.map(toListItem))),

  http.get(`${API_URL}/search-profiles/:id`, ({ params }) => {
    const profile = findProfile(params.id);
    return profile ? HttpResponse.json(profile) : notFound();
  }),

  http.post(`${API_URL}/search-profiles`, async ({ request }) => {
    const body = createSearchProfileSchema.safeParse(await request.json());
    if (!body.success) return invalid(body.error.issues);
    const profile: SearchProfileView = {
      id: Math.max(0, ...db.searchProfiles.map((p) => p.id)) + 1,
      salaryCeiling: null, remoteOk: true, hybridOk: true, onsiteOk: true,
      fullTimeOk: true, partTimeOk: false, contractOk: false, internOk: false,
      ...body.data,
      jobTitles: [], locations: [],
      exclusions: { keywords: [], companies: [], skills: [], markets: [], companySizes: [], sources: [] },
    };
    db.searchProfiles.push(profile);
    return HttpResponse.json(profile, { status: 201 });
  }),

  http.put(`${API_URL}/search-profiles/:id`, async ({ params, request }) => {
    const profile = findProfile(params.id);
    if (!profile) return notFound();
    const body = putSearchProfileSchema.safeParse(await request.json());
    if (!body.success) return invalid(body.error.issues);
    const { locationIds, exclusions, ...fields } = body.data;
    Object.assign(profile, fields, {
      locations: locationIds.flatMap((id) => picklists.locations.filter((l) => l.id === id)),
      exclusions: nameExclusions(exclusions),
    });
    return HttpResponse.json(profile);
  }),

  http.post(`${API_URL}/search-profiles/:id/exclusions/parse`, async ({ params, request }) => {
    if (!findProfile(params.id)) return notFound();
    const body = parseExclusionsSchema.safeParse(await request.json());
    if (!body.success) return invalid(body.error.issues);
    return HttpResponse.json(fakeParse(body.data.text));
  }),

  http.get(`${API_URL}/markets`, () => HttpResponse.json(picklists.markets)),
  http.get(`${API_URL}/sources`, () => HttpResponse.json(picklists.sources)),
  http.get(`${API_URL}/company-sizes`, () => HttpResponse.json(picklists.companySizes)),
  http.get(`${API_URL}/companies`, ({ request }) => HttpResponse.json(search(picklists.companies, request))),
  http.get(`${API_URL}/skills`, ({ request }) => HttpResponse.json(search(picklists.skills, request))),

  http.get(`${API_URL}/locations`, ({ request }) => {
    const q = (new URL(request.url).searchParams.get('q') ?? '').toLowerCase();
    return HttpResponse.json(picklists.locations.filter((l) => l.name.toLowerCase().includes(q)));
  }),
];
