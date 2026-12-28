import { fireEvent, screen } from 'expo-router/testing-library';
import { db } from '../mocks/db';
import { renderApp } from './renderApp';
import { appRoutes } from './routes';

async function openSettings() {
  const router = await renderApp(appRoutes, '/settings');
  await screen.findByLabelText('Applications per company');
  return router;
}

it('shows the saved settings', async () => {
  await openSettings();
  expect(screen.getByLabelText('Applications per company').props.value).toBe('3');
  expect(screen.getByLabelText('Cap window in days').props.value).toBe('90');
  expect(screen.getByLabelText('Default apply mode: A · Review every answer')).toBeChecked();
  expect(screen.getByLabelText('Autopilot answers: Saved answers only')).toBeChecked();
  expect(screen.getByRole('checkbox', { name: 'Skip unless required' })).not.toBeChecked();
});

it('saves every setting in one PATCH', async () => {
  await openSettings();
  await fireEvent.changeText(screen.getByLabelText('Applications per company'), '2');
  await fireEvent.changeText(screen.getByLabelText('Cap window in days'), '60');
  await fireEvent.press(screen.getByLabelText('Default apply mode: B · Fill screen by screen'));
  await fireEvent.press(screen.getByLabelText('Autopilot answers: Saved answers + confident drafts'));
  await fireEvent.press(screen.getByRole('checkbox', { name: 'Skip unless required' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Save' }));
  await screen.findByText('Saved.');
  expect(db.me).toMatchObject({ companyCapMax: 2, companyCapDays: 60, defaultMode: 'B', autopilot: 'confident', skipCoverLetter: true });
});

it('blocks Save on a cap out of range, and × closes the panel', async () => {
  await openSettings();
  await fireEvent.changeText(screen.getByLabelText('Applications per company'), '0');
  expect(screen.getByText('The cap must be 1–100 applications per 1–3650 days.')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
  await fireEvent.press(screen.getByRole('button', { name: 'Close settings' }));
  expect(screen).toHavePathname('/matches');
});
