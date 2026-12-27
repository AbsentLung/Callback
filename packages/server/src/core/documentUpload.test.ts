import { describe, expect, it } from 'vitest';
import {
  attachmentHeader, cleanFilename, contentTypes, detectDocumentKind, kindOfKey,
} from './documentUpload.js';

const bytes = (s: string) => new TextEncoder().encode(s);
const zip = bytes('PK\x03\x04rest-of-zip');

describe('detectDocumentKind', () => {
  it('spots a PDF by its header whatever the name says', () => {
    expect(detectDocumentKind(bytes('%PDF-1.7\n...'), 'cv.txt', 'text/plain')).toBe('pdf');
  });

  it('accepts a zip only when it is named or typed as DOCX', () => {
    expect(detectDocumentKind(zip, 'Resume.DOCX', 'application/octet-stream')).toBe('docx');
    expect(detectDocumentKind(zip, 'resume', contentTypes.docx)).toBe('docx');
    expect(detectDocumentKind(zip, 'photos.zip', 'application/zip')).toBeNull();
  });

  it('rejects anything else, even if it claims to be a PDF', () => {
    expect(detectDocumentKind(bytes('hello'), 'resume.pdf', 'application/pdf')).toBeNull();
    expect(detectDocumentKind(new Uint8Array(), 'resume.pdf', 'application/pdf')).toBeNull();
  });
});

describe('kindOfKey', () => {
  it('reads the kind back from a stored key', () => {
    expect(kindOfKey('resumes/1/abc.docx')).toBe('docx');
    expect(kindOfKey('resumes/1/abc.pdf')).toBe('pdf');
  });
});

describe('cleanFilename', () => {
  it('keeps just the name, without path or control characters', () => {
    expect(cleanFilename('C:\\Users\\sam\\CV.pdf', 'pdf')).toBe('CV.pdf');
    expect(cleanFilename('../../etc/cv\u0000.pdf', 'pdf')).toBe('cv.pdf');
    expect(cleanFilename('  ', 'docx')).toBe('resume.docx');
    expect(cleanFilename(`${'a'.repeat(300)}.pdf`, 'pdf')).toHaveLength(200);
  });
});

describe('attachmentHeader', () => {
  it('sends an ASCII fallback and the exact UTF-8 name', () => {
    expect(attachmentHeader('Résumé "final" (2).pdf')).toBe(
      `attachment; filename="R_sum_ _final_ (2).pdf"; filename*=UTF-8''R%C3%A9sum%C3%A9%20%22final%22%20%282%29.pdf`,
    );
  });
});
