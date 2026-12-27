import { describe, expect, it } from 'vitest';
import { contentTypes, detectDocumentKind, kindOfKey } from './documentUpload.js';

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
