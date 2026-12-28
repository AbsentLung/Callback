import { fillBlankBasics, toAboutYouDraft, toSaveBodies } from './aboutYouDraft';
import { db } from './mocks/db';

const draft = () => toAboutYouDraft(db.me, db.questions);

it('turns the inputs into the two Save bodies', () => {
  const bodies = toSaveBodies({ ...draft(), phone: '  ', desiredSalary: '$210,000', noticeDays: '14', linkedinUrl: 'https://linkedin.com/in/joey' });
  expect(bodies).toMatchObject({
    basics: { fullName: 'Joey', phone: null, homeLocationId: 13, linkedinUrl: 'https://linkedin.com/in/joey' },
    questions: { desiredSalary: 210_000, noticeDays: 14, startDate: '2027-02-01', workAuthorized: true },
  });
});

it('names the first thing to fix', () => {
  expect(toSaveBodies({ ...draft(), fullName: ' ' })).toEqual({ problem: 'Add your full name.' });
  expect(toSaveBodies({ ...draft(), githubUrl: 'github.com/AbsentLung' })).toEqual({ problem: 'GitHub must be a full URL (https://…).' });
  expect(toSaveBodies({ ...draft(), startDate: 'Jan 11' })).toEqual({ problem: 'Start date must look like 2027-02-01.' });
  expect(toSaveBodies({ ...draft(), noticeDays: 'two weeks' })).toEqual({ problem: 'Notice period must be 0 to 365 days.' });
});

it('fills only the blank Basics from the resume', () => {
  const filled = fillBlankBasics({ ...draft(), phone: '', githubUrl: ' ' }, {
    fullName: 'Someone Else', email: null, phone: '(555) 555-0100', linkedinUrl: null, githubUrl: 'https://github.com/example',
  });
  expect(filled).toMatchObject({ fullName: 'Joey', email: 'joey@example.com', phone: '(555) 555-0100', githubUrl: 'https://github.com/example' });
});
