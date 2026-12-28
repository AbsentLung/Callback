import { createEducationSchema } from '@callback/shared';
import * as DocumentPicker from 'expo-document-picker';
import { fireEvent, screen, waitFor } from 'expo-router/testing-library';
import { http, HttpResponse } from 'msw/http';
import { API_URL } from '../api/client';
import { db } from '../mocks/db';
import { parsedResume } from '../mocks/profileHandlers';
import { server } from '../mocks/server';
import { renderApp } from './renderApp';
import { appRoutes } from './routes';

jest.mock('expo-document-picker', () => ({ getDocumentAsync: jest.fn() }));
const getDocument = jest.mocked(DocumentPicker.getDocumentAsync);

async function openProfile() {
  await renderApp(appRoutes, '/profile');
  await screen.findByLabelText('Full name');
}
const save = () => fireEvent.press(screen.getByRole('button', { name: 'Save' }));

it('shows Basics, the resume and Questions from the profile', async () => {
  await openProfile();
  expect(screen.getByLabelText('Email').props.value).toBe('joey@example.com');
  expect(screen.getByText('Williamsburg · Brooklyn')).toBeTruthy();
  expect(screen.getByText('📄 resume.pdf · uploaded Nov 3')).toBeTruthy();
  expect(screen.getByLabelText('Authorized to work in the US: Yes')).toBeChecked();
  expect(screen.getByLabelText('Desired salary').props.value).toBe('175000');
});

it('Save sends Basics and Questions together', async () => {
  await openProfile();
  await fireEvent.changeText(screen.getByLabelText('Full name'), 'Joey Bennett');
  await fireEvent.press(screen.getByLabelText('Remove Williamsburg · Brooklyn'));
  await fireEvent.changeText(screen.getByLabelText('Search places'), 'brook');
  await fireEvent.press(await screen.findByRole('button', { name: 'Add Brooklyn · New York City' }));
  await fireEvent.press(screen.getByLabelText('Willing to relocate: Yes'));
  await fireEvent.press(screen.getByRole('button', { name: /Optional: gender/ }));
  await fireEvent.press(screen.getByLabelText('Veteran: Not a veteran'));
  await save();
  await screen.findByText('Saved.');
  expect(db.me).toMatchObject({ fullName: 'Joey Bennett', homeLocationId: 12 });
  expect(db.questions).toMatchObject({ willingToRelocate: true, veteran: 'notVeteran' });
});

it('blocks Save until the answers are valid', async () => {
  await openProfile();
  await fireEvent.changeText(screen.getByLabelText('Start date (YYYY-MM-DD)'), 'Jan 11');
  expect(screen.getByText('Start date must look like 2027-02-01.')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
});

it('says which part didn’t save', async () => {
  server.use(http.put(`${API_URL}/me/questions`, () => HttpResponse.json({ error: 'Core is down' }, { status: 500 })));
  await openProfile();
  await fireEvent.changeText(screen.getByLabelText('Full name'), 'Joey Bennett');
  await save();
  await screen.findByText('Basics saved, but Questions didn’t: Core is down');
  expect(db.me.fullName).toBe('Joey Bennett');
});

it('replacing the resume uploads it straight away', async () => {
  const file = new File(['%PDF'], 'resume-v2.pdf', { type: 'application/pdf' });
  getDocument.mockResolvedValueOnce({ canceled: false, assets: [{ name: file.name, uri: 'blob:x', mimeType: file.type, size: file.size, lastModified: 0, file }] });
  await openProfile();
  await fireEvent.press(screen.getByRole('button', { name: 'Replace resume' }));
  await screen.findByText(/📄 resume-v2\.pdf · uploaded/);
  await waitFor(() => expect(db.me.resumeName).toBe('resume-v2.pdf'));
});

it('the first upload prefills blank Basics and offers what to add', async () => {
  Object.assign(db.me, { hasResume: false, resumeName: null, resumeUploadedAt: null });
  const file = new File(['%PDF'], 'resume.pdf', { type: 'application/pdf' });
  getDocument.mockResolvedValueOnce({ canceled: false, assets: [{ name: file.name, uri: 'blob:x', mimeType: file.type, size: file.size, lastModified: 0, file }] });
  await openProfile();
  await fireEvent.press(screen.getByRole('button', { name: 'Upload resume' }));
  await screen.findByText('From your resume');
  expect(screen.getByLabelText('Phone').props.value).toBe('(555) 555-0100');
  expect(screen.getByLabelText('Full name').props.value).toBe('Joey');
  expect(screen.getByText('1 entry was unclear and left out.')).toBeTruthy();
  // TypeScript and the Northwind Labs job are already on the profile, so only Redis is new.
  expect(screen.getAllByRole('checkbox').map((c) => c.props.accessibilityLabel)).toEqual(['Skill: Redis · 4y']);
  await fireEvent.press(screen.getByRole('button', { name: 'Add selected' }));
  await waitFor(() => expect(screen.queryByText('From your resume')).toBeNull());
  expect(db.skills.map((s) => s.name)).toContain('Redis');
  expect(db.me.phone).toBeNull();
});

it('retrying Add selected after a failure does not add a school twice', async () => {
  Object.assign(db.me, { hasResume: false, resumeName: null, resumeUploadedAt: null });
  const school = (name: string) => ({ school: name, degree: 'bachelor' as const, fieldOfStudy: null, startDate: null, endDate: null, gpa: null });
  server.use(
    http.post(`${API_URL}/me/resume/parse`, () =>
      HttpResponse.json({ ...parsedResume, skills: [], workHistory: [], education: [school('First University'), school('Second University')], dropped: 0 })),
    // Returning nothing passes the request on to the normal mock.
    http.post(`${API_URL}/me/education`, async ({ request }) =>
      createEducationSchema.parse(await request.clone().json()).school === 'Second University' ? HttpResponse.json({ error: 'Core is down' }, { status: 500 }) : undefined),
  );
  const file = new File(['%PDF'], 'resume.pdf', { type: 'application/pdf' });
  getDocument.mockResolvedValueOnce({ canceled: false, assets: [{ name: file.name, uri: 'blob:x', mimeType: file.type, size: file.size, lastModified: 0, file }] });
  await openProfile();
  await fireEvent.press(screen.getByRole('button', { name: 'Upload resume' }));
  await fireEvent.press(await screen.findByRole('button', { name: 'Add selected' }));
  await screen.findByText('Some weren’t added: Core is down');
  await waitFor(() => expect(screen.getAllByRole('checkbox').map((c) => c.props.accessibilityLabel)).toEqual(['Education: Second University']));
  await fireEvent.press(screen.getByRole('button', { name: 'Add selected' }));
  await screen.findByText('Some weren’t added: Core is down');
  expect(db.education.filter((e) => e.school === 'First University')).toHaveLength(1);
});

describe('Import from LinkedIn', () => {
  const pickZip = (name = 'Basic_LinkedInDataExport.zip') => {
    const file = new File(['PK'], name, { type: 'application/zip' });
    getDocument.mockResolvedValueOnce({ canceled: false, assets: [{ name: file.name, uri: 'blob:x', mimeType: file.type, size: file.size, lastModified: 0, file }] });
  };

  it('fills blank Basics, including the home location, and offers what to add', async () => {
    Object.assign(db.me, { homeLocation: null, homeLocationId: null });
    pickZip();
    await openProfile();
    await fireEvent.press(screen.getByRole('button', { name: 'Import from LinkedIn' }));
    await screen.findByText('From LinkedIn');
    expect(screen.getByLabelText('LinkedIn').props.value).toBe('https://www.linkedin.com/in/joey-example');
    expect(screen.getByLabelText('Full name').props.value).toBe('Joey');
    expect(screen.getByText('Brooklyn · New York City')).toBeTruthy();
    // TypeScript and the Contoso job are already on the profile.
    expect(screen.getAllByRole('checkbox').map((c) => c.props.accessibilityLabel)).toEqual([
      'Skill: PostgreSQL', 'Experience: Fabrikam · Software Engineering Intern', 'Education: Harbor Point Community College',
    ]);
    await fireEvent.press(screen.getByRole('button', { name: 'Add selected' }));
    await waitFor(() => expect(screen.queryByText('From LinkedIn')).toBeNull());
    expect(db.education.map((e) => e.school)).toContain('Harbor Point Community College');
    // Basics wait for Save, like the resume prefill.
    expect(db.me.linkedinUrl).toBeNull();
  });

  it('keeps a home location that is already set', async () => {
    pickZip();
    await openProfile();
    await fireEvent.press(screen.getByRole('button', { name: 'Import from LinkedIn' }));
    await screen.findByText('From LinkedIn');
    expect(screen.getByText('Williamsburg · Brooklyn')).toBeTruthy();
    expect(screen.queryByText('Brooklyn · New York City')).toBeNull();
  });

  it('shows Core’s error for a file that isn’t a ZIP', async () => {
    pickZip('resume.pdf');
    await openProfile();
    await fireEvent.press(screen.getByRole('button', { name: 'Import from LinkedIn' }));
    await screen.findByText('Couldn’t import that file: Upload the ZIP file from LinkedIn’s data export');
    expect(screen.queryByText('From LinkedIn')).toBeNull();
  });
});
