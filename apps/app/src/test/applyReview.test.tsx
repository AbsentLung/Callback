import { fireEvent, screen, waitFor } from 'expo-router/testing-library';
import { http, HttpResponse } from 'msw/http';
import { API_URL } from '../api/client';
import { db } from '../mocks/db';
import { server } from '../mocks/server';
import { renderApp } from './renderApp';
import { appRoutes } from './routes';

// Application 5 (Acme) is waiting in review with the wireframe's five drafted questions.
async function openReview() {
  await renderApp(appRoutes, '/apply/5');
  await screen.findByText('Questions (5)');
}

it('shows the application header and each question with its draft', async () => {
  await openReview();
  expect(screen.getByRole('header', { name: 'Apply · Acme · Software Engineer III' })).toBeTruthy();
  expect(screen.getByLabelText('Answer to: Desired salary').props.value).toBe('$175,000');
  expect(screen.getByLabelText('Answer to: Are you comfortable with on-call one week per month?').props.value).toBe('');
});

it('tags each draft by where it came from', async () => {
  await openReview();
  expect(screen.getAllByLabelText('Saved answer')).toHaveLength(2);
  expect(screen.getByLabelText('Drafted · will save, save to answer bank')).toBeTruthy();
  expect(screen.getByLabelText('Drafted · not saved, save to answer bank')).toBeTruthy();
  expect(screen.getByLabelText('Needs you · will save, save to answer bank')).toBeTruthy();
});

it('clicking a tag toggles saving that answer to the bank', async () => {
  await openReview();
  await fireEvent.press(screen.getByLabelText('Drafted · will save, save to answer bank'));
  expect(screen.getAllByLabelText('Drafted · not saved, save to answer bank')).toHaveLength(2);
});

it('typing an answer to a needs-you question retags it', async () => {
  await openReview();
  const onCall = screen.getByLabelText('Answer to: Are you comfortable with on-call one week per month?');
  await fireEvent.changeText(onCall, 'Yes, one week a month is fine.');
  expect(screen.getByLabelText('Your answer · will save, save to answer bank')).toBeTruthy();
  expect(screen.queryByLabelText(/^Needs you/)).toBeNull();
});

const onCallQuestion = 'Answer to: Are you comfortable with on-call one week per month?';

it('shows the apply steps, waiting for you', async () => {
  await openReview();
  expect(screen.getByLabelText('Step: Waiting for you')).toBeTruthy();
});

it('locks Approve & submit until every required question has an answer, then sends the answers', async () => {
  await openReview();
  const approveButton = () => screen.getByRole('button', { name: 'Approve & submit' });
  expect(approveButton()).toBeDisabled();

  await fireEvent.changeText(screen.getByLabelText(onCallQuestion), 'Yes, one week a month is fine.');
  await fireEvent.press(screen.getByLabelText('Drafted · will save, save to answer bank'));
  expect(approveButton()).toBeEnabled();
  await fireEvent.press(approveButton());

  await screen.findByText('Approved. Apply is submitting your answers.');
  expect(screen.getByLabelText('Step: Submitting')).toBeTruthy();
  const sent = db.applications.find((a) => a.id === 5)?.answers ?? [];
  expect(sent).toHaveLength(5);
  expect(sent[4]).toMatchObject({ answer: 'Yes, one week a month is fine.' });
});

it('marks required questions, and a blank optional one does not block Approve', async () => {
  await openReview();
  expect(screen.getAllByLabelText('Required')).toHaveLength(3);
  await fireEvent.changeText(screen.getByLabelText(onCallQuestion), 'Yes');
  await fireEvent.changeText(screen.getByLabelText('Answer to: Tell us about a system you designed end to end.'), '');
  expect(screen.getByRole('button', { name: 'Approve & submit' })).toBeEnabled();
  expect(screen.getByText('Every required question has an answer.')).toBeTruthy();
});

it('opens the attempt approve returns when its id is new', async () => {
  server.use(
    http.post(`${API_URL}/applications/5/approve`, () =>
      HttpResponse.json({
        id: 7, title: 'Software Engineer III', companyName: 'Acme', mode: 'A', status: 'running', handoff: null,
        error: null, appliedAt: null,
        location: null, salaryMin: null, salaryMax: null, unansweredDrafts: 0,
      }, { status: 202 })),
  );
  await openReview();
  await fireEvent.changeText(screen.getByLabelText(onCallQuestion), 'Yes');
  await fireEvent.press(screen.getByRole('button', { name: 'Approve & submit' }));
  await waitFor(() => expect(screen).toHavePathname('/apply/7'));
});

it('sends each answer with its save-to-bank choice', async () => {
  let body: unknown;
  server.events.on('request:start', async ({ request }) => {
    if (request.url.endsWith('/approve')) body = await request.clone().json();
  });
  await openReview();
  await fireEvent.changeText(screen.getByLabelText(onCallQuestion), 'Yes');
  await fireEvent.press(screen.getByLabelText('Drafted · will save, save to answer bank'));
  await fireEvent.press(screen.getByRole('button', { name: 'Approve & submit' }));
  await screen.findByText('Approved. Apply is submitting your answers.');
  expect(body).toEqual({
    answers: [
      { question: 'Are you authorized to work in the US?', answer: 'Yes', saveToBank: false },
      { question: 'Desired salary', answer: '$175,000', saveToBank: false },
      { question: 'Why do you want to work at Acme?', answer: expect.any(String), saveToBank: false },
      { question: 'Tell us about a system you designed end to end.', answer: expect.any(String), saveToBank: false },
      { question: 'Are you comfortable with on-call one week per month?', answer: 'Yes', saveToBank: true },
    ],
  });
});

it('Cancel stops the apply and goes back to matches', async () => {
  await openReview();
  await fireEvent.press(screen.getByRole('button', { name: 'Cancel' }));
  await waitFor(() => expect(screen).toHavePathname('/matches'));
  expect(db.applications.some((a) => a.id === 5)).toBe(false);
});

it('Save for later keeps edits and goes to Needs you', async () => {
  await openReview();
  await fireEvent.changeText(screen.getByLabelText(onCallQuestion), 'Yes');
  await fireEvent.press(screen.getByLabelText('Drafted · will save, save to answer bank'));
  await fireEvent.press(screen.getByRole('button', { name: 'Save for later' }));
  await waitFor(() => expect(screen).toHavePathname('/applications'));

  const drafts = db.drafts.filter((d) => d.applicationId === 5);
  expect(drafts[4]).toMatchObject({ answer: 'Yes', saveToBank: true });
  expect(drafts[2]).toMatchObject({ saveToBank: false });
});

it('reopening a saved review shows the saved edits', async () => {
  const onCall = db.drafts.find((d) => d.applicationId === 5 && d.answer === null);
  if (onCall) onCall.answer = 'Yes, saved earlier';
  await openReview();
  expect(screen.getByLabelText(onCallQuestion).props.value).toBe('Yes, saved earlier');
  expect(screen.getByRole('button', { name: 'Approve & submit' })).toBeEnabled();
});

it('refetches the application when Core says the attempt ended', async () => {
  const listeners = new Map<string, (m: { data: string }) => void>();
  class OneSource {
    addEventListener(name: string, l: (m: { data: string }) => void) {
      listeners.set(name, l);
    }
    close() {}
  }
  Object.assign(globalThis, { EventSource: OneSource });
  try {
    await openReview();
    const app = db.applications.find((a) => a.id === 5)!;
    app.appliedAt = '2026-12-27T10:05:00Z';
    listeners.get('ended')?.({ data: JSON.stringify({ at: '2026-12-27T10:05:00Z' }) });
    await screen.findByText('No questions to review.');
  } finally {
    Reflect.deleteProperty(globalThis, 'EventSource');
  }
});
