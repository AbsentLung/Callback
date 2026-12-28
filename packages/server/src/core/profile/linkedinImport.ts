import {
  createEducationSchema, createWorkHistorySchema, type degreeSchema, type Location, type ResumeParseResult,
} from '@callback/shared';
import JSZip from 'jszip';
import { z } from 'zod';
import { HttpError } from '../errors.js';
import { parseCsv } from './csv.js';

export const maxExportBytes = 25 * 1024 * 1024;
// Per file, unzipped: the CSVs we read are small, and a zip can claim anything.
export const maxEntryBytes = 2 * 1024 * 1024;

// Only these are read; the rest of the export (messages, connections) is never opened.
const wanted = ['Profile.csv', 'Email Addresses.csv', 'PhoneNumbers.csv', 'Positions.csv', 'Education.csv', 'Skills.csv'];

export type ExportFiles = Map<string, Record<string, string>[]>;
export type ResolvePlace = (raw: string) => Promise<Location | null>;

function readCapped(file: JSZip.JSZipObject): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    const stream = file.nodeStream('nodebuffer');
    stream.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size <= maxEntryBytes) return void chunks.push(chunk);
      // Stop inflating: the size is only known as it unzips.
      stream.pause();
      stream.removeAllListeners('data');
      reject(new HttpError(413, `${file.name} in the export is too large`));
    });
    stream.on('error', (err: Error) => reject(new HttpError(400, 'The export ZIP is damaged', { cause: err })));
    stream.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
  });
}

// LinkedIn puts the CSVs at the top level, but a re-zipped export may nest them in a folder.
export async function readExport(bytes: Uint8Array): Promise<ExportFiles> {
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(bytes);
  } catch (err) {
    throw new HttpError(400, 'Upload the ZIP file from LinkedIn’s data export', { cause: err });
  }
  const files: ExportFiles = new Map();
  for (const entry of Object.values(zip.files)) {
    const base = entry.name.split('/').pop()!;
    const name = wanted.find((w) => w.toLowerCase() === base.toLowerCase());
    if (!entry.dir && name && !files.has(name)) files.set(name, parseCsv(await readCapped(entry)));
  }
  if (!files.has('Profile.csv')) throw new HttpError(400, 'This ZIP has no Profile.csv; is it a LinkedIn data export?');
  return files;
}

type Degree = z.infer<typeof degreeSchema>;

const months = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

// "Jan 2020", "2020" or "2020-01-15": a month or a year alone becomes its first day. undefined = unreadable.
export function exportDate(raw: string): string | null | undefined {
  const text = raw.trim().toLowerCase();
  if (!text) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return z.iso.date().safeParse(text).success ? text : undefined;
  const year = /^(\d{4})$/.exec(text);
  if (year) return `${year[1]}-01-01`;
  const monthYear = /^([a-z]{3})[a-z]*\.? (\d{4})$/.exec(text);
  const month = monthYear ? months.indexOf(monthYear[1]!) + 1 : 0;
  return month ? `${monthYear![2]}-${String(month).padStart(2, '0')}-01` : undefined;
}

const degreeRules: [Degree, RegExp][] = [
  ['doctorate', /\b(ph\s?d|doctor\w*|ed\s?d|jd|md)\b/],
  ['master', /\b(master\w*|mba|msc|ms|ma|meng|mfa)\b/],
  ['bachelor', /\b(bachelor\w*|bsc|bs|ba|beng|bfa)\b/],
  ['associate', /\bassociate\w*\b/],
  ['highSchool', /\b(high school|secondary school|ged)\b/],
];

export function degreeOf(name: string): Degree {
  const text = name.toLowerCase().replace(/[.']/g, '');
  return degreeRules.find(([, re]) => re.test(text))?.[0] ?? 'other';
}

function basicsFrom(files: ExportFiles): ResumeParseResult['basics'] {
  const profile = files.get('Profile.csv')?.[0] ?? {};
  const fullName = [profile['First Name'], profile['Last Name']].filter(Boolean).join(' ') || null;
  const emails = files.get('Email Addresses.csv') ?? [];
  const email = (emails.find((e) => e['Primary'] === 'Yes') ?? emails[0])?.['Email Address'] ?? '';
  const phone = (files.get('PhoneNumbers.csv') ?? []).find((p) => p['Number'])?.['Number'] ?? null;
  return {
    fullName, email: z.email().safeParse(email).success ? email : null, phone,
    linkedinUrl: null, githubUrl: null,
  };
}

// Proposals only, like resume parse: the user confirms each one through the profile routes.
export async function importLinkedIn(files: ExportFiles, resolvePlace: ResolvePlace): Promise<ResumeParseResult> {
  let dropped = 0;
  const workHistory: ResumeParseResult['workHistory'] = [];
  for (const p of files.get('Positions.csv') ?? []) {
    const startDate = exportDate(p['Started On'] ?? '');
    const endDate = exportDate(p['Finished On'] ?? '');
    const row = createWorkHistorySchema.safeParse({
      company: p['Company Name'], title: p['Title'], startDate, endDate,
    });
    if (row.success && endDate !== undefined) workHistory.push(row.data);
    else dropped++;
  }
  const education: ResumeParseResult['education'] = [];
  for (const e of files.get('Education.csv') ?? []) {
    const startDate = exportDate(e['Start Date'] ?? '');
    const endDate = exportDate(e['End Date'] ?? '');
    const row = createEducationSchema.safeParse({
      school: e['School Name'], degree: degreeOf(e['Degree Name'] ?? ''), fieldOfStudy: null,
      startDate, endDate, gpa: null,
    });
    if (row.success && startDate !== undefined && endDate !== undefined) education.push(row.data);
    else dropped++;
  }
  const seen = new Set<string>();
  const skills: ResumeParseResult['skills'] = [];
  for (const s of files.get('Skills.csv') ?? []) {
    const name = s['Name']?.trim();
    if (name && !seen.has(name.toLowerCase())) {
      seen.add(name.toLowerCase());
      skills.push({ name, years: null });
    }
  }
  const place = files.get('Profile.csv')?.[0]?.['Geo Location'] ?? '';
  return {
    basics: basicsFrom(files), skills, workHistory, education,
    homeLocation: place ? await resolvePlace(place) : null, dropped, truncated: false,
  };
}
