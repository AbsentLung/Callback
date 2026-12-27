import { fireEvent, screen, waitFor, within } from 'expo-router/testing-library';
import { Dimensions } from 'react-native';
import { db } from '../mocks/db';
import { renderApp } from './renderApp';
import { appRoutes } from './routes';

const narrow = Dimensions.get('window');

beforeEach(() => {
  Dimensions.set({ window: { ...narrow, width: 1280, height: 800 } });
});
afterEach(() => {
  Dimensions.set({ window: narrow });
});

async function openFeed() {
  const router = await renderApp(appRoutes, '/matches');
  await screen.findByText('Why it fits · 92');
  return router;
}

it('shows the top match in the detail pane', async () => {
  await openFeed();
  expect(screen.getByRole('header').props.children).toEqual(['Ramp', ' · ', 'Senior Backend Engineer']);
  expect(screen.getByText(/Manhattan · Hybrid · \$190-240K · posted 2d ago/)).toBeTruthy();
  expect(screen.getByText(/Ramp is hiring a Senior Backend Engineer/)).toBeTruthy();
});

it('selecting another card shows it in the pane', async () => {
  await openFeed();
  await fireEvent.press(screen.getByLabelText('Hex · Staff Engineer'));
  expect(await screen.findByText('Why it fits · 88')).toBeTruthy();
});

it('Apply ▾ lists the modes, marks the default, and applies in the chosen one', async () => {
  const router = await openFeed();
  await fireEvent.press(screen.getByLabelText('Apply, choose mode'));
  expect(await screen.findByText('A · Review every answer (default)')).toBeTruthy();
  await fireEvent.press(screen.getByText('B · Fill screen by screen'));
  await screen.findByRole('header', { name: /Apply · Ramp · Senior Backend Engineer/ });
  expect(router.getPathname()).toBe('/apply/7');
  expect(db.applications.at(-1)?.mode).toBe('B');
});

it('Save moves the match to Saved, and the pane moves on to the next one', async () => {
  await openFeed();
  const pane = within(screen.getByLabelText('Job details'));
  await fireEvent.press(pane.getByText('Save'));
  await screen.findByText('Saved (4)');
  expect(await screen.findByText('Why it fits · 88')).toBeTruthy();
  await waitFor(() => expect(db.matches.find((m) => m.job.company.name === 'Ramp')?.state).toBe('saved'));
});
