import { fireEvent, screen, waitFor, within } from 'expo-router/testing-library';
import { http, HttpResponse } from 'msw/http';
import { API_URL } from '../api/client';
import { db, match } from '../mocks/db';
import { server } from '../mocks/server';
import { renderApp } from './renderApp';
import { appRoutes as routes } from './routes';

const ramp = 'Ramp · Senior Backend Engineer';

async function openFeed() {
  const router = await renderApp(routes, '/matches');
  await screen.findByLabelText(ramp);
  return router;
}

it('lists new matches by score with counts on each tab', async () => {
  await openFeed();
  expect(screen.getByText('New (8)')).toBeTruthy();
  expect(screen.getByText('Saved (3)')).toBeTruthy();
  expect(screen.getByText('Skipped (1)')).toBeTruthy();
  expect(screen.getByText('Applied (1)')).toBeTruthy();
  const scores = screen.getAllByLabelText(/^Score /).map((el) => el.props.accessibilityLabel);
  expect(scores.slice(0, 3)).toEqual(['Score 92', 'Score 88', 'Score 74']);
  expect(screen.getByText('Manhattan · Hybrid · $190-240K')).toBeTruthy();
});

it('skipping moves a match from New to Skipped', async () => {
  await openFeed();
  await fireEvent.press(screen.getByLabelText(`Skip ${ramp}`));
  await screen.findByText('New (7)');
  expect(screen.getByText('Skipped (2)')).toBeTruthy();
  expect(screen.queryByLabelText(ramp)).toBeNull();
});

it('skipping a job skips it in every search profile', async () => {
  const rampMatch = db.matches.find((m) => m.job.company.name === 'Ramp')!;
  db.matches.push({ ...match(2, 'Ramp', 'Senior Backend Engineer', 80), job: rampMatch.job });
  await openFeed();
  await fireEvent.press(screen.getByLabelText(`Skip ${ramp}`));
  await screen.findByText('New (7)');
  expect(db.matches.filter((m) => m.job.id === rampMatch.job.id).map((m) => m.state)).toEqual(['skipped', 'skipped']);
});

it('voting saves +1, and pressing it again clears the vote', async () => {
  await openFeed();
  const card = within(screen.getByLabelText(ramp));
  await fireEvent.press(card.getByLabelText('Thumbs up'));
  await waitFor(() => expect(db.matches.find((m) => m.job.company.name === 'Ramp')?.vote).toBe(1));
  await waitFor(() => expect(card.getByLabelText('Thumbs up').props.accessibilityState.selected).toBe(true));
  await fireEvent.press(card.getByLabelText('Thumbs up'));
  await waitFor(() => expect(db.matches.find((m) => m.job.company.name === 'Ramp')?.vote).toBeNull());
});

it('switches tabs and search profiles', async () => {
  await openFeed();
  await fireEvent.press(screen.getByText('Saved (3)'));
  expect(await screen.findByLabelText('Linear · Senior Backend Engineer')).toBeTruthy();

  await fireEvent.press(screen.getByLabelText('Choose search profile'));
  await fireEvent.press(screen.getByText('Staff, remote'));
  await fireEvent.press(await screen.findByText(/^New/));
  expect(await screen.findByLabelText('Figma · Staff Engineer')).toBeTruthy();
});

it('applying opens the apply screen for the new application', async () => {
  const router = await openFeed();
  await fireEvent.press(screen.getByLabelText(`Apply to ${ramp}`));
  await screen.findByRole('header', { name: /Apply · Ramp · Senior Backend Engineer/ });
  expect(router.getPathname()).toBe('/apply/7');
});

it('shows the company cap message when Core refuses an apply', async () => {
  await openFeed();
  await fireEvent.press(screen.getByLabelText('Apply to Plaid · Senior Software Engineer'));
  expect(await screen.findByText('Plaid: 3 of 3 applications in the last 90 days')).toBeTruthy();
});

it('on a narrow screen, tapping a card opens its detail full screen', async () => {
  const router = await openFeed();
  await fireEvent.press(screen.getByLabelText(ramp));
  expect(await screen.findByText('Why it fits · 92')).toBeTruthy();
  expect(router.getPathname()).toMatch(/^\/matches\/\d+$/);
});

it('loads the next page through the cursor when the list reaches its end', async () => {
  for (let i = 0; i < 30; i++) db.matches.push(match(1, `Company ${i}`, 'Engineer', 30 - i / 10));
  const urls: string[] = [];
  const listener = ({ request }: { request: Request }) => void urls.push(request.url);
  server.events.on('request:start', listener);
  await openFeed();
  expect(screen.getByText('New (38)')).toBeTruthy();
  await fireEvent(screen.getByLabelText('Matches'), 'endReached');
  await waitFor(() => expect(urls.some((url) => url.includes('cursor=25'))).toBe(true));
  server.events.removeListener('request:start', listener);
});

it('says so when the search profiles fail to load', async () => {
  server.use(http.get(`${API_URL}/search-profiles`, () => HttpResponse.json({ error: 'Core is down' }, { status: 500 })));
  await renderApp(routes, '/matches');
  await screen.findByText('Couldn’t load search profiles: Core is down');
});
