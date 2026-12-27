import * as DocumentPicker from 'expo-document-picker';
import { fireEvent, screen } from 'expo-router/testing-library';
import { db } from '../mocks/db';
import { renderApp } from './renderApp';
import { appRoutes } from './routes';

jest.mock('expo-document-picker', () => ({ getDocumentAsync: jest.fn() }));
const getDocument = jest.mocked(DocumentPicker.getDocumentAsync);

function picked(name: string): DocumentPicker.DocumentPickerResult {
  const file = new File(['Dear Acme'], name, { type: 'application/pdf' });
  return { canceled: false, assets: [{ name, uri: `blob:${name}`, mimeType: 'application/pdf', size: file.size, lastModified: 0, file }] };
}

async function openReview() {
  await renderApp(appRoutes, '/apply/5');
  await screen.findByText('Questions (5)');
}

it('uploads a picked cover letter and shows it attached', async () => {
  getDocument.mockResolvedValueOnce(picked('acme-letter.pdf'));
  await openReview();
  expect(screen.getByText('Cover letter (not required)')).toBeTruthy();

  await fireEvent.press(screen.getByRole('button', { name: 'Upload cover letter' }));
  await screen.findByText('📄 Cover letter attached');
  expect(screen.getByRole('button', { name: 'Replace cover letter' })).toBeTruthy();
  expect(db.applications.find((a) => a.id === 5)?.hasCoverLetter).toBe(true);
});

it('does nothing when the picker is cancelled', async () => {
  getDocument.mockResolvedValueOnce({ canceled: true, assets: null });
  await openReview();
  await fireEvent.press(screen.getByRole('button', { name: 'Upload cover letter' }));
  expect(screen.getByText('Cover letter (not required)')).toBeTruthy();
  expect(db.applications.find((a) => a.id === 5)?.hasCoverLetter).toBe(false);
});
