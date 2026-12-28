import * as DocumentPicker from 'expo-document-picker';
import { fireEvent, screen, waitFor } from 'expo-router/testing-library';
import { delay } from 'msw';
import { http, HttpResponse } from 'msw/http';
import { API_URL } from '../api/client';
import { db } from '../mocks/db';
import { server } from '../mocks/server';
import { renderApp } from './renderApp';
import { appRoutes } from './routes';

jest.mock('expo-document-picker', () => ({ getDocumentAsync: jest.fn() }));
const getDocument = jest.mocked(DocumentPicker.getDocumentAsync);

beforeEach(() => {
  db.me.onboardedAt = null;
});

const press = (name: string) => fireEvent.press(screen.getByRole('button', { name }));
const step = () => screen.getByLabelText('Setup step').props.children.join('');

async function openSetup() {
  await renderApp(appRoutes, '/');
  await screen.findByRole('header', { name: 'Welcome to Callback' });
}

async function toBasics() {
  await openSetup();
  await press('Next');
  await screen.findByLabelText('Full name');
}

describe('the home route', () => {
  it('opens setup until it is done, waiting for /me so Matches never shows first', async () => {
    let answered = false;
    server.use(http.get(`${API_URL}/me`, async () => {
      await delay(50);
      answered = true;
    }));
    await renderApp(appRoutes, '/');
    expect(answered).toBe(false);
    expect(screen).toHavePathname('/');
    await screen.findByRole('header', { name: 'Welcome to Callback' });
    expect(screen).toHavePathname('/welcome');
  });

  it('goes to Matches once setup is done', async () => {
    db.me.onboardedAt = '2026-12-28T10:00:00Z';
    await renderApp(appRoutes, '/');
    await waitFor(() => expect(screen).toHavePathname('/matches'));
  });

  it('leaves direct links alone before setup is done', async () => {
    await renderApp(appRoutes, '/search-profiles');
    await screen.findByRole('button', { name: 'Senior SWE' });
    expect(screen).toHavePathname('/search-profiles');
  });
});

it('keeps what the resume step filled in for Basics', async () => {
  const file = new File(['PK'], 'Basic_LinkedInDataExport.zip', { type: 'application/zip' });
  getDocument.mockResolvedValueOnce({ canceled: false, assets: [{ name: file.name, uri: 'blob:x', mimeType: file.type, size: file.size, lastModified: 0, file }] });
  await openSetup();
  expect(screen.queryByLabelText('Full name')).toBeNull();
  await fireEvent.press(await screen.findByRole('button', { name: 'Import from LinkedIn' }));
  await screen.findByText('From LinkedIn');
  await press('Next');
  expect(screen.getByLabelText('LinkedIn').props.value).toBe('https://www.linkedin.com/in/joey-example');
});

it('Basics saves before moving on, and says when it couldn’t', async () => {
  server.use(http.patch(`${API_URL}/me`, () => HttpResponse.json({ error: 'Core is down' }, { status: 500 }), { once: true }));
  await toBasics();
  await fireEvent.changeText(screen.getByLabelText('Full name'), 'Joey Bennett');
  await press('Next');
  await screen.findByText('Nothing saved. Basics failed: Core is down');
  expect(step()).toBe('Step 2 of 4 · Basics');
  await press('Next');
  await waitFor(() => expect(step()).toBe('Step 3 of 4 · Search profile'));
  expect(db.me.fullName).toBe('Joey Bennett');
});

describe('the search profile step', () => {
  beforeEach(() => {
    db.searchProfiles = [];
  });

  it('creates "My search" once, even after Back and Next', async () => {
    await toBasics();
    await press('Next');
    await fireEvent.press(await screen.findByRole('button', { name: 'Create “My search”' }));
    await waitFor(() => expect(screen.getByLabelText('Name').props.value).toBe('My search'));
    await press('Back');
    await press('Next');
    await waitFor(() => expect(screen.getByLabelText('Name').props.value).toBe('My search'));
    expect(screen.queryByRole('button', { name: 'Create “My search”' })).toBeNull();
    expect(db.searchProfiles.map((p) => p.name)).toEqual(['My search']);
  });

  it('creates nothing when skipped', async () => {
    await toBasics();
    await press('Skip this step');
    await screen.findByRole('button', { name: 'Create “My search”' });
    await press('Skip this step');
    await screen.findByText('Step 4 of 4 · Companies to watch');
    expect(db.searchProfiles).toEqual([]);
  });

});

it('the search profile step opens an existing profile instead of creating one', async () => {
  const before = db.searchProfiles.length;
  await toBasics();
  await press('Skip this step');
  await waitFor(() => expect(screen.getByLabelText('Name').props.value).toBe('Senior SWE'));
  expect(screen.queryByRole('button', { name: 'Create “My search”' })).toBeNull();
  await press('Next');
  await screen.findByText('Step 4 of 4 · Companies to watch');
  expect(db.searchProfiles).toHaveLength(before);
});

describe('finishing', () => {
  it('Finish marks setup done, then opens Matches', async () => {
    await openSetup();
    await press('Skip this step');
    await press('Skip this step');
    await press('Skip this step');
    await screen.findByLabelText('Watch a company');
    await press('Finish');
    await waitFor(() => expect(screen).toHavePathname('/matches'));
    expect(db.me.onboardedAt).not.toBeNull();
  });

  it('Skip setup stays put until the save succeeds', async () => {
    server.use(http.patch(`${API_URL}/me`, () => HttpResponse.json({ error: 'Core is down' }, { status: 500 }), { once: true }));
    await openSetup();
    await press('Skip setup');
    await screen.findByText('Couldn’t finish setup: Core is down');
    expect(screen).toHavePathname('/welcome');
    expect(db.me.onboardedAt).toBeNull();
    await press('Skip setup');
    await waitFor(() => expect(screen).toHavePathname('/matches'));
    expect(db.me.onboardedAt).not.toBeNull();
  });
});
