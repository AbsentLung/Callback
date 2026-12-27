import { fireEvent, screen } from 'expo-router/testing-library';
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
  expect(screen.getByLabelText('Answer to: Desired salary').props.value).toBe('$200,000');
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
