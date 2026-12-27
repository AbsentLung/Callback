import { fireEvent, screen, waitFor, within } from 'expo-router/testing-library';
import { Dimensions } from 'react-native';
import { application, db } from '../mocks/db';
import { server } from '../mocks/server';
import { renderApp } from './renderApp';
import { appRoutes } from './routes';

const narrow = Dimensions.get('window');
const wide = () => Dimensions.set({ window: { ...narrow, width: 1280, height: 800 } });
afterEach(() => {
  Dimensions.set({ window: narrow });
});

function rowNames() {
  return within(screen.getByLabelText('Applications'))
    .getAllByRole('button')
    .map((row) => row.props.accessibilityLabel as string);
}

it('lists applied jobs newest first with tab counts', async () => {
  await renderApp(appRoutes, '/applications');
  await screen.findByText('Ramp · Senior Backend Engineer');
  expect(rowNames()).toEqual([
    'Ramp · Senior Backend Engineer',
    'Hex · Staff Engineer',
    'Plaid · Senior Software Engineer',
    'Ramp · Staff Backend Engineer',
  ]);
  expect(screen.getByRole('tab', { name: 'Applied (4)' })).toBeSelected();
  expect(screen.getByRole('tab', { name: 'Needs you (2)' })).toBeTruthy();
  expect(screen.getByText('Remote (US) · $210-260K')).toBeTruthy();
});

it('shows the first application in the side pane on a wide screen', async () => {
  wide();
  await renderApp(appRoutes, '/applications');
  const pane = await screen.findByLabelText('Application details');
  await within(pane).findByText('Ramp: 2 of 3 applications in the last 90 days');
  expect(within(pane).getByRole('header', { name: 'Ramp · Senior Backend Engineer' })).toBeTruthy();
  expect(within(pane).getByText(/Joey_Resume_2026\.pdf \(download\)/)).toBeTruthy();
  expect(within(pane).getByText('Cover letter: none')).toBeTruthy();
  expect(within(pane).getByText('Answers sent (5)')).toBeTruthy();
  expect(within(pane).getByText(/Mode A · Manhattan · Hybrid · \$190-240K/)).toBeTruthy();
});

it('selecting a row shows its details', async () => {
  wide();
  await renderApp(appRoutes, '/applications');
  await screen.findByLabelText('Application details');
  await fireEvent.press(screen.getByRole('button', { name: 'Hex · Staff Engineer' }));
  // The pane remounts per application and renders nothing until its detail loads.
  await screen.findByRole('header', { name: 'Hex · Staff Engineer' });
  const pane = screen.getByLabelText('Application details');
  expect(within(pane).getByText('Hex: 1 of 3 applications in the last 90 days')).toBeTruthy();
});

it('on a narrow screen, tapping a row opens its details with a way back', async () => {
  await renderApp(appRoutes, '/applications');
  await fireEvent.press(await screen.findByRole('button', { name: 'Plaid · Senior Software Engineer' }));
  await screen.findByRole('header', { name: 'Plaid · Senior Software Engineer' });
  await fireEvent.press(screen.getByRole('button', { name: '← Back to applications' }));
  expect(screen.getByLabelText('Applications')).toBeTruthy();
});

it('the Needs you tab comes from the URL and switching tabs updates it', async () => {
  await renderApp(appRoutes, '/applications?tab=needsYou');
  await screen.findByText('Acme · Software Engineer III');
  expect(screen.getByRole('tab', { name: 'Needs you (2)' })).toBeSelected();

  await fireEvent.press(screen.getByRole('tab', { name: 'Applied (4)' }));
  await screen.findByText('Hex · Staff Engineer');
  expect(screen).toHaveSearchParams({ tab: 'applied' });
});

it('searches by company or title without changing the counts', async () => {
  await renderApp(appRoutes, '/applications');
  await screen.findByText('Hex · Staff Engineer');
  await fireEvent.changeText(screen.getByLabelText('Search company or title'), 'ramp');
  await waitFor(() => expect(rowNames()).toEqual(['Ramp · Senior Backend Engineer', 'Ramp · Staff Backend Engineer']));
  expect(screen.getByRole('tab', { name: 'Applied (4)' })).toBeTruthy();

  await fireEvent.changeText(screen.getByLabelText('Search company or title'), 'staff');
  await waitFor(() => expect(rowNames()).toEqual(['Hex · Staff Engineer', 'Ramp · Staff Backend Engineer']));

  await fireEvent.changeText(screen.getByLabelText('Search company or title'), 'nobody');
  await screen.findByText('No matches.');
});

it('loads the next page when the list scrolls to the end', async () => {
  for (let i = 0; i < 30; i++) {
    db.applications.push(application(100 + i, `Co${i}`, 'Engineer', 'C', null, `2026-11-${String((i % 28) + 1).padStart(2, '0')}T10:00:00Z`));
  }
  const cursors: (string | null)[] = [];
  server.events.on('request:start', ({ request }) => {
    const url = new URL(request.url);
    if (url.pathname.endsWith('/applications') && url.searchParams.get('tab') === 'applied') {
      cursors.push(url.searchParams.get('cursor'));
    }
  });
  await renderApp(appRoutes, '/applications');
  await screen.findByText('Hex · Staff Engineer');
  await fireEvent(screen.getByLabelText('Applications'), 'endReached');
  // FlatList only renders the first rows, so check the request rather than the row count.
  await waitFor(() => expect(cursors).toEqual([null, '25']));
});
