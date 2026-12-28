import { fireEvent, screen, waitFor } from 'expo-router/testing-library';
import { application, db } from '../mocks/db';
import { needsYouReason } from '../components/NeedsYouRow';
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

it('labels every handoff', () => {
  const base = { id: 1, title: 'T', companyName: 'C', mode: 'A' as const, appliedAt: null, location: null, salaryMin: null, salaryMax: null };
  expect(needsYouReason({ ...base, handoff: 'unsupported', unansweredDrafts: 0 })).toBe('Form not supported');
  expect(needsYouReason({ ...base, handoff: null, unansweredDrafts: 0 })).toBe('Ready for review');
  expect(needsYouReason({ ...base, handoff: null, unansweredDrafts: 2 })).toBe('New questions (2)');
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
    await screen.findByRole('button', { name: 'Resume Northwind Labs' });
    expect(screen.getByRole('button', { name: 'Dismiss Northwind Labs' })).toBeTruthy();
    expect(db.applications.find((a) => a.id === 40)?.appliedAt).toBeNull();
  });
});
