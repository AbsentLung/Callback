import { answersQuerySchema, createAnswerSchema, patchAnswerSchema } from '@callback/shared';
import { http, HttpResponse } from 'msw/http';
import { API_URL } from '../api/client';
import { db } from './db';

const error = (status: number, message: string) => HttpResponse.json({ error: message }, { status });
const invalid = (issues: unknown) => HttpResponse.json({ error: 'Invalid request', issues }, { status: 400 });
const newestFirst = () => [...db.answerBank].sort((a, b) => b.id - a.id);
const taken = (question: string, exceptId?: number) =>
  db.answerBank.some((a) => a.id !== exceptId && a.question.toLowerCase() === question.toLowerCase());
const dupe = () => error(409, 'You already have a saved answer for this question');

// Like Core's /answers, except search: a substring match on question or answer stands in for trigram relevance.
export const answerHandlers = [
  http.get(`${API_URL}/answers`, ({ request }) => {
    const query = answersQuerySchema.parse(Object.fromEntries(new URL(request.url).searchParams));
    const q = query.q?.toLowerCase();
    const found = newestFirst().filter((a) => !q || `${a.question}\n${a.answer}`.toLowerCase().includes(q));
    const start = Number(query.cursor ?? 0);
    const end = start + query.limit;
    return HttpResponse.json({ items: found.slice(start, end), nextCursor: end < found.length ? String(end) : null });
  }),

  http.post(`${API_URL}/answers`, async ({ request }) => {
    const body = createAnswerSchema.safeParse(await request.json());
    if (!body.success) return invalid(body.error.issues);
    if (taken(body.data.question)) return dupe();
    const created = {
      ...body.data, id: Math.max(0, ...db.answerBank.map((a) => a.id)) + 1, approved: true, firstUsedAt: null, createdAt: new Date().toISOString(),
    };
    db.answerBank.push(created);
    return HttpResponse.json(created, { status: 201 });
  }),

  http.patch(`${API_URL}/answers/:id`, async ({ params, request }) => {
    const found = db.answerBank.find((a) => a.id === Number(params.id));
    if (!found) return error(404, 'Answer not found');
    const body = patchAnswerSchema.safeParse(await request.json());
    if (!body.success) return invalid(body.error.issues);
    if (body.data.question && taken(body.data.question, found.id)) return dupe();
    Object.assign(found, body.data);
    return HttpResponse.json(found);
  }),

  http.delete(`${API_URL}/answers/:id`, ({ params }) => {
    const before = db.answerBank.length;
    db.answerBank = db.answerBank.filter((a) => a.id !== Number(params.id));
    return db.answerBank.length < before ? new HttpResponse(null, { status: 204 }) : error(404, 'Answer not found');
  }),
];
