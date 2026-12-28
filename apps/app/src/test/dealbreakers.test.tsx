import { fireEvent, screen, within } from 'expo-router/testing-library';
import { http, HttpResponse } from 'msw/http';
import { Dimensions } from 'react-native';
import { API_URL } from '../api/client';
import { db } from '../mocks/db';
import { server } from '../mocks/server';
import { renderApp } from './renderApp';
import { appRoutes } from './routes';

const narrow = Dimensions.get('window');
afterEach(() => {
  Dimensions.set({ window: narrow });
});

// Senior SWE starts with Crypto and Meta as dealbreakers.
async function openEditor() {
  Dimensions.set({ window: { ...narrow, width: 1280, height: 800 } });
  await renderApp(appRoutes, '/search-profiles');
  const editor = await screen.findByLabelText('Profile editor');
  await within(editor).findByText('Crypto');
  return editor;
}

const saved = () => db.searchProfiles.find((p) => p.id === 1)?.exclusions;

async function save(editor: ReturnType<typeof screen.getByLabelText>) {
  await fireEvent.press(within(editor).getByRole('button', { name: 'Save' }));
  await within(editor).findByText('Saved. Matches will be re-ranked.');
}

it('picks, searches, types and removes dealbreakers by hand, then saves them', async () => {
  const editor = await openEditor();
  await fireEvent.press(within(editor).getByRole('button', { name: 'Pick Markets' }));
  await fireEvent.press(await within(editor).findByRole('menuitem', { name: 'Gambling' }));
  await fireEvent.press(within(editor).getByRole('button', { name: 'Pick Company sizes' }));
  await fireEvent.press(await within(editor).findByRole('menuitem', { name: 'Enterprise (1,001+)' }));
  await fireEvent.changeText(within(editor).getByLabelText('Search skills'), 'ph');
  await fireEvent.press(await within(editor).findByRole('button', { name: 'Add PHP' }));
  await fireEvent.press(within(editor).getByRole('button', { name: 'Add keyword' }));
  await fireEvent.changeText(within(editor).getByLabelText('Add keyword'), 'blockchain');
  await fireEvent(within(editor).getByLabelText('Add keyword'), 'submitEditing');
  await fireEvent.press(within(editor).getByRole('button', { name: 'Remove Meta' }));
  await save(editor);

  expect(saved()).toEqual({
    keywords: ['blockchain'],
    companies: [],
    skills: [{ id: 1, name: 'PHP' }],
    markets: [{ id: 1, name: 'Crypto' }, { id: 2, name: 'Gambling' }],
    companySizes: [{ id: 3, name: 'Enterprise (1,001+)' }],
    sources: [],
  });
});

it('Interpret fills in chips from plain English, adding to what is there', async () => {
  const editor = await openEditor();
  expect(within(editor).getByRole('button', { name: 'Interpret' })).toBeDisabled();
  await fireEvent.changeText(
    within(editor).getByLabelText('Describe your dealbreakers'),
    'no crypto or gambling, nothing over 1,000 people, skip Meta, and nothing that mentions PHP',
  );
  await fireEvent.press(within(editor).getByRole('button', { name: 'Interpret' }));
  await within(editor).findByText('Gambling');
  expect(within(editor).getByText('Enterprise (1,001+)')).toBeTruthy();
  expect(within(editor).getByText('PHP')).toBeTruthy();
  expect(within(editor).getAllByText('Meta')).toHaveLength(1);
  // Interpret only proposes; nothing is saved until Save.
  expect(saved()?.markets).toEqual([{ id: 1, name: 'Crypto' }]);
  await save(editor);
  expect(saved()?.markets.map((m) => m.name)).toEqual(['Crypto', 'Gambling']);
});

it('shows why Interpret failed', async () => {
  server.use(
    http.post(`${API_URL}/search-profiles/:id/exclusions/parse`, () =>
      HttpResponse.json({ error: 'The model is not running' }, { status: 502 }),
    ),
  );
  const editor = await openEditor();
  await fireEvent.changeText(within(editor).getByLabelText('Describe your dealbreakers'), 'no crypto');
  await fireEvent.press(within(editor).getByRole('button', { name: 'Interpret' }));
  await within(editor).findByText('Couldn’t interpret that: The model is not running');
});
