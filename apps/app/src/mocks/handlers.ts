import type { ApplicationsPage } from '@callback/shared';
import { http, HttpResponse } from 'msw/http';
import { API_URL } from '../api/client';
import { applications } from './fixtures';

export const handlers = [
  http.get(`${API_URL}/applications`, ({ request }) => {
    const tab = new URL(request.url).searchParams.get('tab') ?? 'applied';
    const needsYou = applications.filter((a) => a.appliedAt === null);
    const applied = applications
      .filter((a) => a.appliedAt !== null)
      .sort((a, b) => (b.appliedAt ?? '').localeCompare(a.appliedAt ?? ''));
    const body: ApplicationsPage = {
      items: tab === 'needsYou' ? needsYou : applied,
      nextCursor: null,
      counts: { needsYou: needsYou.length, applied: applied.length },
    };
    return HttpResponse.json(body);
  }),
];
