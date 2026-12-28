import { fireEvent, screen, waitFor, within } from 'expo-router/testing-library';
import { db } from '../mocks/db';
import { renderApp } from './renderApp';
import { appRoutes } from './routes';

async function openProfile() {
  await renderApp(appRoutes, '/profile');
  await screen.findByText('TypeScript · 8y');
}

it('shows skills with years, experience and education', async () => {
  await openProfile();
  expect(screen.getByText('Postgres · 7y')).toBeTruthy();
  expect(await screen.findByText('Northwind Labs · Senior Software Engineer')).toBeTruthy();
  expect(screen.getByText('2018 – 2024')).toBeTruthy();
  expect(await screen.findByText('Lakeview State University · B.S./B.A. Computer Engineering')).toBeTruthy();
});

it('adds a known or new skill, edits its years in place, and removes one', async () => {
  await openProfile();
  await fireEvent.changeText(screen.getByLabelText('Add skill'), 'PHP');
  await fireEvent.press(await screen.findByRole('button', { name: 'Add PHP' }));
  await screen.findByText('PHP');
  await fireEvent.changeText(screen.getByLabelText('Add skill'), 'Redis');
  await fireEvent.press(await screen.findByRole('button', { name: 'Add new skill “Redis”' }));
  await screen.findByText('Redis');

  await fireEvent.press(screen.getByRole('button', { name: 'Edit years of TypeScript' }));
  await fireEvent.changeText(screen.getByLabelText('Years of TypeScript'), '9');
  await fireEvent(screen.getByLabelText('Years of TypeScript'), 'submitEditing');
  await screen.findByText('TypeScript · 9y');

  await fireEvent.press(screen.getByRole('button', { name: 'Remove Postgres' }));
  await waitFor(() => expect(screen.queryByText('Postgres · 7y')).toBeNull());
  expect(db.skills.map((s) => `${s.name} ${s.years}`)).toEqual(['PHP null', 'Redis null', 'TypeScript 9']);
});

it('adds, edits and removes experience', async () => {
  await openProfile();
  await fireEvent.press(await screen.findByRole('button', { name: '+ Add experience' }));
  const form = within(screen.getByLabelText('New experience'));
  await fireEvent.changeText(form.getByLabelText('Company'), 'Fabrikam');
  expect(form.getByText('Add the company and title.')).toBeTruthy();
  await fireEvent.changeText(form.getByLabelText('Title'), 'Staff Engineer');
  await fireEvent.changeText(form.getByLabelText('Started (YYYY-MM-DD)'), 'Oct 2024');
  expect(form.getByText('Dates must look like 2018-04-01; leave the end blank if it’s current.')).toBeTruthy();
  await fireEvent.changeText(form.getByLabelText('Started (YYYY-MM-DD)'), '2024-10-01');
  await fireEvent.press(form.getByRole('button', { name: 'Save' }));
  await screen.findByText('Fabrikam · Staff Engineer');
  expect(screen.getByText('2024 – now')).toBeTruthy();

  await fireEvent.press(screen.getByRole('button', { name: 'Edit Contoso · Software Engineer' }));
  await fireEvent.press(within(screen.getByLabelText('Editing Contoso')).getByRole('button', { name: 'Remove' }));
  await waitFor(() => expect(screen.queryByText('Contoso · Software Engineer')).toBeNull());
  expect(db.workHistory.map((w) => w.company)).toEqual(['Northwind Labs', 'Fabrikam']);
});

it('adds education with a degree', async () => {
  await openProfile();
  await fireEvent.press(await screen.findByRole('button', { name: '+ Add education' }));
  const form = within(screen.getByLabelText('New education'));
  await fireEvent.changeText(form.getByLabelText('School'), 'Riverside Community College');
  await fireEvent.press(form.getByLabelText('Degree: Associate'));
  await fireEvent.press(form.getByRole('button', { name: 'Save' }));
  await screen.findByText('Riverside Community College · Associate');
  expect(db.education.at(-1)).toMatchObject({ school: 'Riverside Community College', degree: 'associate', endDate: null });
});
