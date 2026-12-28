import { fireEvent, screen, waitFor, within } from 'expo-router/testing-library';
import { db } from '../mocks/db';
import { renderApp } from './renderApp';
import { appRoutes } from './routes';

async function openScreen() {
  await renderApp(appRoutes, '/watched-companies');
  return within(await screen.findByLabelText('Ramp'));
}

it('lists watched companies by name with their boards, and warns when one has none', async () => {
  const ramp = await openScreen();
  expect(ramp.getByText('Ashby · ramp')).toBeTruthy();
  expect(screen.getByText('No board yet, so Callback can’t check Hex’s openings.')).toBeTruthy();
});

it('watches a known company, or names a new one', async () => {
  await openScreen();
  await fireEvent.changeText(screen.getByLabelText('Watch a company'), 'Meta');
  await fireEvent.press(await screen.findByRole('button', { name: 'Add Meta' }));
  await screen.findByLabelText('Meta');
  await fireEvent.changeText(screen.getByLabelText('Watch a company'), 'Linear');
  await fireEvent.press(await screen.findByRole('button', { name: 'Add new company “Linear”' }));
  await screen.findByLabelText('Linear');
  expect(db.watchedCompanies.map((w) => w.name).sort()).toEqual(['Hex', 'Linear', 'Meta', 'Ramp']);
});

it('adds a board on the chosen ATS and removes one', async () => {
  const ramp = await openScreen();
  const hex = within(screen.getByLabelText('Hex'));
  await fireEvent.press(await hex.findByLabelText('Greenhouse board for Hex'));
  await fireEvent.changeText(hex.getByLabelText('Board name for Hex'), 'hex');
  await fireEvent.press(hex.getByRole('button', { name: 'Add board for Hex' }));
  await within(await screen.findByLabelText('Hex')).findByText('Greenhouse · hex');
  await fireEvent.press(ramp.getByLabelText('Remove Ashby · ramp'));
  await within(await screen.findByLabelText('Ramp')).findByText('No board yet, so Callback can’t check Ramp’s openings.');
});

it('shows why a board was refused, and stops watching', async () => {
  await openScreen();
  const hex = within(screen.getByLabelText('Hex'));
  await fireEvent.press(await hex.findByLabelText('Ashby board for Hex'));
  await fireEvent.changeText(hex.getByLabelText('Board name for Hex'), 'ramp');
  await fireEvent.press(hex.getByRole('button', { name: 'Add board for Hex' }));
  await screen.findByText('Couldn’t add that board: Already exists');
  await fireEvent.press(screen.getByRole('button', { name: 'Stop watching Hex' }));
  await waitFor(() => expect(screen.queryByLabelText('Hex')).toBeNull());
  expect(db.watchedCompanies.map((w) => w.name)).toEqual(['Ramp']);
});
