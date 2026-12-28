import { screen, waitFor } from 'expo-router/testing-library';
import { http, HttpResponse } from 'msw/http';
import { API_URL } from '../api/client';
import { server } from '../mocks/server';
import { renderApp } from './renderApp';
import { appRoutes } from './routes';

const routes = { ...appRoutes, 'matches/index': () => null };

it('redirects / to the matches feed once setup is done', async () => {
  const router = await renderApp(routes, '/');
  // It waits for /me before choosing.
  await waitFor(() => expect(router.getPathname()).toBe('/matches'));
});

it('shows the needs-you count from the API', async () => {
  await renderApp(routes, '/matches');
  expect(await screen.findByText('Needs you (2)')).toBeTruthy();
});

it('hides the needs-you button when nothing needs you', async () => {
  let answered = false;
  server.use(
    http.get(`${API_URL}/applications`, () => {
      answered = true;
      return HttpResponse.json({ items: [], nextCursor: null, counts: { needsYou: 0, applied: 4 } });
    }),
  );
  await renderApp(routes, '/matches');
  await waitFor(() => expect(answered).toBe(true));
  await screen.findByText('Callback');
  expect(screen.queryByText(/Needs you/)).toBeNull();
});
