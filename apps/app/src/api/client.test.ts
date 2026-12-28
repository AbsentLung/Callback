import { http, HttpResponse } from 'msw/http';
import { z } from 'zod';
import { server } from '../mocks/server';
import { api, API_URL, ApiError } from './client';

it("shows Core's { error } message", async () => {
  server.use(http.post(`${API_URL}/thing`, () => HttpResponse.json({ error: 'Ramp: 3 of 3 applications' }, { status: 409 })));
  await expect(api('/thing', z.unknown(), { method: 'POST', body: '{}' })).rejects.toEqual(
    new ApiError(409, 'Ramp: 3 of 3 applications'),
  );
});

it('falls back to the status when the error body is not JSON', async () => {
  server.use(http.get(`${API_URL}/thing`, () => new HttpResponse('oops', { status: 500 })));
  await expect(api('/thing', z.unknown())).rejects.toThrow('Request failed (500)');
});

it('sends a JSON content-type only with a JSON body', async () => {
  const seen: (string | null)[] = [];
  server.use(
    http.post(`${API_URL}/thing`, ({ request }) => {
      seen.push(request.headers.get('content-type'));
      return new HttpResponse(null, { status: 202 });
    }),
  );
  await api('/thing', z.undefined(), { method: 'POST' });
  await api('/thing', z.undefined(), { method: 'POST', body: '{}' });
  const form = new FormData();
  form.append('file', new Blob(['hi'], { type: 'application/pdf' }), 'letter.pdf');
  await api('/thing', z.undefined(), { method: 'POST', body: form });
  expect(seen.slice(0, 2)).toEqual([null, 'application/json']);
  expect(seen[2]).toMatch(/^multipart\/form-data; boundary=/);
});

it('names the mismatched fields when a reply breaks the contract', async () => {
  server.use(http.get(`${API_URL}/thing`, () => HttpResponse.json([{ id: 1 }])));
  await expect(api('/thing?q=a', z.array(z.object({ id: z.number(), locations: z.array(z.string()) })))).rejects.toThrow(
    'Unexpected reply from GET /thing (0.locations)',
  );
});
