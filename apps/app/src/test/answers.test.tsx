import { fireEvent, screen, waitFor } from 'expo-router/testing-library';
import { http, HttpResponse } from 'msw/http';
import { API_URL } from '../api/client';
import { db } from '../mocks/db';
import { server } from '../mocks/server';
import { renderApp } from './renderApp';
import { appRoutes } from './routes';

async function openAnswers() {
  await renderApp(appRoutes, '/answers');
  await screen.findByText('Desired salary');
}

const questions = () => screen.getAllByRole('button', { name: /^Edit “/ }).map((b) => b.props.accessibilityLabel);

it('lists saved answers newest first, with when each was added', async () => {
  await openAnswers();
  expect(questions()[0]).toBe('Edit “Are you comfortable with on-call?”');
  expect(questions().at(-1)).toBe('Edit “Are you authorized to work in the US?”');
  expect(screen.getAllByText('added Dec 3')).toHaveLength(2);
});

it('searches answers as well as questions', async () => {
  await openAnswers();
  await fireEvent.changeText(screen.getByLabelText('Search questions or answers'), 'northwind');
  await waitFor(() => expect(questions()).toEqual(['Edit “Tell us about a project you led.”']));
  await fireEvent.changeText(screen.getByLabelText('Search questions or answers'), 'zzz');
  await screen.findByText('No matches.');
});

it('tags an unapproved answer, and Approve clears the tag', async () => {
  await openAnswers();
  expect(screen.getAllByText('Not approved')).toHaveLength(1);
  await fireEvent.press(screen.getByRole('button', { name: 'Approve “Are you comfortable with on-call?”' }));
  await waitFor(() => expect(screen.queryByText('Not approved')).toBeNull());
  expect(db.answerBank.find((a) => a.id === 5)?.approved).toBe(true);
});

it('edits a row in place and saves it', async () => {
  await openAnswers();
  await fireEvent.press(screen.getByRole('button', { name: 'Edit “Desired salary”' }));
  await fireEvent.changeText(screen.getByLabelText('Answer'), '$190,000');
  await fireEvent.press(screen.getByRole('button', { name: 'Save' }));
  await screen.findByText('$190,000');
  expect(screen.queryByLabelText('Answer')).toBeNull();
  expect(db.answerBank.find((a) => a.id === 2)?.answer).toBe('$190,000');
});

it('deletes an answer', async () => {
  await openAnswers();
  await fireEvent.press(screen.getByRole('button', { name: 'Edit “Desired salary”' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Delete' }));
  await waitFor(() => expect(screen.queryByText('Desired salary')).toBeNull());
  expect(db.answerBank).toHaveLength(4);
});

it('adds a new answer, and shows Core’s error for a duplicate question', async () => {
  await openAnswers();
  await fireEvent.press(screen.getByRole('button', { name: '+ New answer' }));
  expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
  await fireEvent.changeText(screen.getByLabelText('Question'), 'desired salary');
  await fireEvent.changeText(screen.getByLabelText('Answer'), '$1');
  await fireEvent.press(screen.getByRole('button', { name: 'Save' }));
  await screen.findByText('Couldn’t save: You already have a saved answer for this question');
  await fireEvent.changeText(screen.getByLabelText('Question'), 'Do you need sponsorship?');
  await fireEvent.changeText(screen.getByLabelText('Answer'), 'No');
  await fireEvent.press(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(questions()[0]).toBe('Edit “Do you need sponsorship?”'));
  expect(screen.queryByLabelText('New answer')).toBeNull();
});

it('loads the next page with the cursor', async () => {
  db.answerBank.push(...Array.from({ length: 30 }, (_, i) => ({
    id: 100 + i, question: `Question ${i}`, answer: 'x', approved: true, firstUsedAt: null, createdAt: '2026-12-21T15:00:00Z',
  })));
  const cursors: (string | null)[] = [];
  server.events.on('request:start', ({ request }) => {
    const url = new URL(request.url);
    if (url.pathname.endsWith('/answers')) cursors.push(url.searchParams.get('cursor'));
  });
  await renderApp(appRoutes, '/answers');
  await screen.findByText('Question 29');
  expect(screen.queryByText('Desired salary')).toBeNull();
  await fireEvent(screen.getByLabelText('Saved answers'), 'endReached');
  // FlatList only renders the first rows, so check the request rather than the rows.
  await waitFor(() => expect(cursors).toEqual([null, '25']));
  server.events.removeAllListeners();
});

it('says when the list fails to load', async () => {
  server.use(http.get(`${API_URL}/answers`, () => HttpResponse.json({ error: 'Core is down' }, { status: 500 })));
  await renderApp(appRoutes, '/answers');
  await screen.findByText('Couldn’t load your answers: Core is down');
});
