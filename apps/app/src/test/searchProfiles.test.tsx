import { fireEvent, screen, waitFor, within } from 'expo-router/testing-library';
import { Dimensions } from 'react-native';
import { db } from '../mocks/db';
import { renderApp } from './renderApp';
import { appRoutes } from './routes';

const narrow = Dimensions.get('window');
afterEach(() => {
  Dimensions.set({ window: narrow });
});

async function openEditor() {
  Dimensions.set({ window: { ...narrow, width: 1280, height: 800 } });
  await renderApp(appRoutes, '/search-profiles');
  return screen.findByLabelText('Profile editor');
}

const profile1 = () => db.searchProfiles.find((p) => p.id === 1);

it('lists profiles with salary and places, and links from the top bar', async () => {
  await renderApp(appRoutes, '/matches');
  await fireEvent.press(await screen.findByText('Search profiles'));
  await screen.findByText('$180K+ · Manhattan, Williamsburg, United States');
  expect(screen.getByRole('button', { name: 'Staff, remote' })).toBeTruthy();
});

it('opens the first profile with its fields filled in', async () => {
  const editor = await openEditor();
  expect(within(editor).getByLabelText('Name').props.value).toBe('Senior SWE');
  expect(within(editor).getByText('Staff Backend Engineer')).toBeTruthy();
  expect(within(editor).getByText('Manhattan · New York City')).toBeTruthy();
  expect(within(editor).getByRole('checkbox', { name: 'Remote' })).toBeChecked();
  expect(within(editor).getByRole('checkbox', { name: 'Onsite' })).not.toBeChecked();
  expect(within(editor).getByLabelText('Salary floor').props.value).toBe('$180,000');
});

it('saves every edit in one PUT, keeping the dealbreakers', async () => {
  const editor = await openEditor();
  await fireEvent.press(within(editor).getByRole('button', { name: 'Add job title' }));
  await fireEvent.changeText(within(editor).getByLabelText('Add job title'), 'Senior Full-Stack Engineer');
  await fireEvent(within(editor).getByLabelText('Add job title'), 'submitEditing');
  await fireEvent.press(within(editor).getByRole('button', { name: 'Remove Staff Backend Engineer' }));
  await fireEvent.press(within(editor).getByRole('button', { name: 'Remove United States' }));
  await fireEvent.changeText(within(editor).getByLabelText('Search places'), 'brook');
  await fireEvent.press(await within(editor).findByRole('button', { name: 'Add Brooklyn · New York City' }));
  await fireEvent.press(within(editor).getByRole('checkbox', { name: 'Onsite' }));
  await fireEvent.changeText(within(editor).getByLabelText('Salary ceiling'), '$250,000');
  await fireEvent.press(within(editor).getByRole('button', { name: 'Save' }));

  await within(editor).findByText('Saved. Matches will be re-ranked.');
  expect(profile1()).toMatchObject({
    jobTitles: ['Senior Software Engineer', 'Senior Full-Stack Engineer'],
    onsiteOk: true,
    salaryCeiling: 250_000,
  });
  expect(profile1()?.locations.map((l) => l.name)).toEqual(['Manhattan', 'Williamsburg', 'Brooklyn']);
  expect(profile1()?.exclusions.companies).toEqual([{ id: 1, name: 'Meta' }]);
  await screen.findByText('$180-250K · Manhattan, Williamsburg, Brooklyn');
});

it("won't save a ceiling below the floor or a blank name", async () => {
  const editor = await openEditor();
  await fireEvent.changeText(within(editor).getByLabelText('Salary ceiling'), '100000');
  expect(within(editor).getByText('The ceiling is below the floor.')).toBeTruthy();
  expect(within(editor).getByRole('button', { name: 'Save' })).toBeDisabled();
  await fireEvent.changeText(within(editor).getByLabelText('Salary ceiling'), '');
  await fireEvent.changeText(within(editor).getByLabelText('Name'), '');
  expect(within(editor).getByText('Give the profile a name.')).toBeTruthy();
});

it('New profile creates one and opens it', async () => {
  await openEditor();
  await fireEvent.press(screen.getByRole('button', { name: '+ New profile' }));
  await waitFor(() => expect(screen.getByLabelText('Name').props.value).toBe('New profile'));
  expect(screen.getByRole('button', { name: 'New profile' })).toBeSelected();
  expect(db.searchProfiles).toHaveLength(3);
});

it('on a narrow screen, tapping a profile opens it with a way back', async () => {
  await renderApp(appRoutes, '/search-profiles');
  await fireEvent.press(await screen.findByRole('button', { name: 'Staff, remote' }));
  await waitFor(() => expect(screen.getByLabelText('Name').props.value).toBe('Staff, remote'));
  await fireEvent.press(screen.getByRole('button', { name: '← Back to profiles' }));
  expect(screen.getByLabelText('Search profiles')).toBeTruthy();
});
