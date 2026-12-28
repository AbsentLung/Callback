import { addBoardRequestSchema, boardSourceNames, watchCompanyRequestSchema } from '@callback/shared';
import { http, HttpResponse } from 'msw/http';
import { API_URL } from '../api/client';
import { db } from './db';
import { picklists } from './picklists';

const error = (status: number, message: string) => HttpResponse.json({ error: message }, { status });
const byName = () => db.watchedCompanies.sort((a, b) => a.name.localeCompare(b.name));
let nextCompanyId = 500;

// Like Core: watch a known company or name one, then add and remove its ATS boards.
export const watchedCompanyHandlers = [
  http.get(`${API_URL}/me/watched-companies`, () => HttpResponse.json(byName())),

  http.post(`${API_URL}/me/watched-companies`, async ({ request }) => {
    const body = watchCompanyRequestSchema.safeParse(await request.json());
    if (!body.success) return HttpResponse.json({ error: 'Invalid request', issues: body.error.issues }, { status: 400 });
    const input = body.data;
    const known = 'companyId' in input
      ? picklists.companies.find((c) => c.id === input.companyId)
      : picklists.companies.find((c) => c.name.toLowerCase() === input.name.toLowerCase());
    if ('companyId' in input && !known) return error(404, 'Company not found');
    const company = known ? { id: known.id, name: known.name } : { id: nextCompanyId++, name: 'name' in input ? input.name : '' };
    if (db.watchedCompanies.some((w) => w.id === company.id)) return error(409, `You already watch ${company.name}`);
    const watched = { ...company, boards: [] };
    db.watchedCompanies.push(watched);
    return HttpResponse.json(watched, { status: 201 });
  }),

  http.delete(`${API_URL}/me/watched-companies/:companyId`, ({ params }) => {
    const before = db.watchedCompanies.length;
    db.watchedCompanies = db.watchedCompanies.filter((w) => w.id !== Number(params.companyId));
    return db.watchedCompanies.length < before ? new HttpResponse(null, { status: 204 }) : error(404, 'Not watched');
  }),

  http.post(`${API_URL}/companies/:id/boards`, async ({ params, request }) => {
    const company = db.watchedCompanies.find((w) => w.id === Number(params.id));
    if (!company) return error(404, 'Company not found');
    const body = addBoardRequestSchema.safeParse(await request.json());
    if (!body.success) return HttpResponse.json({ error: 'Invalid request', issues: body.error.issues }, { status: 400 });
    const source = picklists.sources.find((s) => s.id === body.data.sourceId);
    if (!source || !(boardSourceNames as readonly string[]).includes(source.name)) {
      return error(400, 'Only Greenhouse, Lever and Ashby have boards');
    }
    const taken = db.watchedCompanies.some((w) =>
      w.boards.some((b) => b.sourceId === source.id && b.boardToken === body.data.boardToken));
    // Core's unique-violation handler says only this.
    if (taken) return error(409, 'Already exists');
    const board = { sourceId: source.id, sourceName: source.name, boardToken: body.data.boardToken };
    company.boards.push(board);
    return HttpResponse.json(board, { status: 201 });
  }),

  http.delete(`${API_URL}/companies/:id/boards/:sourceId/:boardToken`, ({ params }) => {
    const company = db.watchedCompanies.find((w) => w.id === Number(params.id));
    const at = company?.boards.findIndex((b) => b.sourceId === Number(params.sourceId) && b.boardToken === params.boardToken) ?? -1;
    if (!company || at < 0) return error(404, 'Board not found');
    company.boards.splice(at, 1);
    return new HttpResponse(null, { status: 204 });
  }),
];
