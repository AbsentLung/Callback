import type { FastifyRequest } from 'fastify';
import { HttpError } from './errors.js';

export const maxDocumentBytes = 10 * 1024 * 1024;

export type DocumentKind = 'pdf' | 'docx';

export const contentTypes: Record<DocumentKind, string> = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
};

const startsWith = (bytes: Uint8Array, prefix: number[]) =>
  prefix.every((b, i) => bytes[i] === b);

// Trust the file's bytes, not the client's mimetype; a DOCX is a zip, so also want the name or type.
export function detectDocumentKind(
  bytes: Uint8Array,
  filename: string,
  mimetype: string,
): DocumentKind | null {
  if (startsWith(bytes, [0x25, 0x50, 0x44, 0x46, 0x2d])) return 'pdf';
  const isZip = startsWith(bytes, [0x50, 0x4b, 0x03, 0x04]);
  const saysDocx = filename.toLowerCase().endsWith('.docx') || mimetype === contentTypes.docx;
  return isZip && saysDocx ? 'docx' : null;
}

export function kindOfKey(key: string): DocumentKind {
  return key.endsWith('.docx') ? 'docx' : 'pdf';
}

// Reads the one uploaded file; multipart's fileSize limit turns an oversize file into a 413.
export async function readDocumentUpload(
  req: FastifyRequest,
): Promise<{ bytes: Uint8Array; kind: DocumentKind }> {
  if (!req.isMultipart()) throw new HttpError(415, 'Send the file as multipart/form-data');
  const file = await req.file();
  if (!file) throw new HttpError(400, 'No file uploaded');
  const bytes = new Uint8Array(await file.toBuffer());
  const kind = detectDocumentKind(bytes, file.filename, file.mimetype);
  if (!kind) throw new HttpError(415, 'File must be a PDF or DOCX');
  return { bytes, kind };
}
