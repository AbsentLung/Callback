import { fireEvent, screen, waitFor } from 'expo-router/testing-library';
import { application, db } from '../mocks/db';
import { needsYou } from '../components/NeedsYouRow';
import { renderApp } from './renderApp';
import { appRoutes } from './routes';

async function openNeedsYou() {
  await renderApp(appRoutes, '/applications?tab=needsYou');
  await screen.findByText('Acme · Software Engineer III');
}

it('says why each attempt stopped', async () => {
  await openNeedsYou();
  // Acme has one draft with no answer; Linear hit a sign-in page.
  expect(screen.getByText('New questions (1) · Mode A')).toBeTruthy();
  expect(screen.getByText('Needs you to sign in · Mode C')).toBeTruthy();
});

it('Resume on new questions opens the review', async () => {
  await openNeedsYou();
  await fireEvent.press(screen.getByRole('button', { name: 'Resume Acme' }));
  await screen.findByRole('header', { name: 'Apply · Acme · Software Engineer III' });
});

it('Resume after a sign-in handoff retries as a new attempt and opens that one', async () => {
  await openNeedsYou();
  await fireEvent.press(screen.getByRole('button', { name: 'Resume Linear' }));
  await screen.findByRole('header', { name: 'Apply · Linear · Backend Engineer' });
  const retried = db.applications.at(-1);
  expect(retried).toMatchObject({ companyName: 'Linear', handoff: null });
  expect(retried?.id).not.toBe(6);
  expect(screen).toHavePathname(`/apply/${retried?.id}`);
});

it('Resume shows the error when the company is at its cap', async () => {
  db.applications.push(application(50, 'Plaid', 'Staff Engineer', 'C', 'unsupported', null));
  await openNeedsYou();
  await fireEvent.press(screen.getByRole('button', { name: 'Resume Plaid' }));
  await screen.findByText('Plaid: 3 of 3 applications in the last 90 days');
});

it('Dismiss removes the attempt from Needs you and updates the counts', async () => {
  await openNeedsYou();
  await fireEvent.press(screen.getByRole('button', { name: 'Dismiss Linear' }));
  await waitFor(() => expect(screen.queryByText('Linear · Backend Engineer')).toBeNull());
  expect(screen.getByRole('tab', { name: 'Needs you (1)' })).toBeTruthy();
  expect(db.applications.find((a) => a.id === 6)?.dismissedAt).not.toBeNull();
});

it('picks the reason and action in order: handoff first, then status', () => {
  const base = { id: 1, title: 'T', companyName: 'C', mode: 'A' as const, appliedAt: null, location: null, salaryMin: null, salaryMax: null, unansweredDrafts: 0 };
  expect(needsYou({ ...base, handoff: 'unclear', status: 'stopped' }).action).toBe('resolve');
  expect(needsYou({ ...base, handoff: 'newQuestions', unansweredDrafts: 2 })).toEqual({ reason: 'New questions (2)', action: 'review' });
  expect(needsYou({ ...base, handoff: 'unsupported', status: 'stopped' })).toEqual({ reason: 'Form not supported', action: 'retry' });
  expect(needsYou({ ...base, handoff: null, status: 'waitingForReview' })).toEqual({ reason: 'Ready for review', action: 'review' });
  expect(needsYou({ ...base, handoff: null, status: 'running' })).toEqual({ reason: 'In progress', action: 'open' });
  expect(needsYou({ ...base, handoff: null, status: 'stopped', error: null })).toEqual({ reason: 'Stopped before submitting', action: 'retry' });
  expect(needsYou({ ...base, handoff: null, status: 'stopped', error: 'The form timed out' }).reason).toBe('The form timed out');
  // Before Core sends status, no handoff still reads as ready for review.
  expect(needsYou({ ...base, handoff: null }).action).toBe('review');
});

// Both used to read "Ready for review", and Resume opened a review with nothing to approve.
it('a failed attempt shows its error, and Resume retries it', async () => {
  db.applications.push(application(41, 'Contoso', 'Backend Engineer', 'B', null, null, { status: 'stopped', error: 'The form timed out' }));
  await openNeedsYou();
  expect(screen.getByText('The form timed out · Mode B')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Resume Contoso' }));
  await waitFor(() => expect(db.applications.find((a) => a.id === 41)?.dismissedAt).not.toBeNull());
  const retried = db.applications.at(-1);
  expect(retried).toMatchObject({ companyName: 'Contoso', status: 'running' });
  await waitFor(() => expect(screen).toHavePathname(`/apply/${retried?.id}`));
});

it('a running attempt says In progress, and Open shows it without retrying', async () => {
  db.applications.push(application(42, 'Contoso', 'Platform Engineer', 'C', null, null, { status: 'running' }));
  const count = db.applications.length;
  await openNeedsYou();
  expect(screen.getByText('In progress · Mode C')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Resume Contoso' })).toBeNull();
  await fireEvent.press(screen.getByRole('button', { name: 'Open Contoso' }));
  expect(screen).toHavePathname('/apply/42');
  expect(db.applications).toHaveLength(count);
});

describe('an unclear attempt', () => {
  beforeEach(() => {
    db.applications.push(application(40, 'Northwind Labs', 'Platform Engineer', 'C', 'unclear', null));
  });

  it('asks whether it went through, with no Resume or Dismiss until it is settled', async () => {
    await renderApp(appRoutes, '/applications?tab=needsYou');
    await screen.findByText('Not sure this went through. Check your email or the company’s site. · Mode C');
    expect(screen.getByRole('button', { name: 'Northwind Labs: it went through' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Resume Northwind Labs' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Dismiss Northwind Labs' })).toBeNull();
  });

  it('"It went through" moves it to Applied', async () => {
    await renderApp(appRoutes, '/applications?tab=needsYou');
    await fireEvent.press(await screen.findByRole('button', { name: 'Northwind Labs: it went through' }));
    await waitFor(() => expect(screen.queryByText(/Northwind Labs · Platform Engineer/)).toBeNull());
    expect(db.applications.find((a) => a.id === 40)?.appliedAt).not.toBeNull();
  });

  it('"It didn\'t" settles it, then Resume and Dismiss come back', async () => {
    await renderApp(appRoutes, '/applications?tab=needsYou');
    await fireEvent.press(await screen.findByRole('button', { name: 'Northwind Labs: it didn’t go through' }));
    await screen.findByText('You checked and it didn’t go through. · Mode C');
    expect(screen.getByRole('button', { name: 'Resume Northwind Labs' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Dismiss Northwind Labs' })).toBeTruthy();
    expect(db.applications.find((a) => a.id === 40)).toMatchObject({ handoff: null, status: 'stopped', appliedAt: null });
  });
});
