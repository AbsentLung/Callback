import { describe, expect, it } from 'vitest';
import { parseCsv } from './csv.js';
import { degreeOf, exportDate, importLinkedIn, maxEntryBytes, readExport } from './linkedinImport.js';
import { exportCsvs, exportZip } from './fixtures/linkedinExport.js';

describe('parseCsv', () => {
  it('handles a BOM, quoted commas, doubled quotes, newlines in quotes and CRLF', () => {
    expect(parseCsv('\uFEFFa,b\r\n"x, y","say ""hi""\nthere"\r\n\r\n')).toEqual([{ a: 'x, y', b: 'say "hi"\nthere' }]);
    expect(parseCsv('')).toEqual([]);
  });
});

describe('exportDate', () => {
  it.each([
    ['Mar 2022', '2022-03-01'], ['September 2019', '2019-09-01'], ['2019', '2019-01-01'],
    ['2020-05-17', '2020-05-17'], ['', null], ['Someday', undefined], ['2020-02-31', undefined],
  ])('%s → %s', (raw, date) => {
    expect(exportDate(raw)).toBe(date);
  });
});

describe('degreeOf', () => {
  it.each([
    ['Bachelor of Science - BS', 'bachelor'], ["Master's degree", 'master'], ['MBA', 'master'],
    ['PhD', 'doctorate'], ['Associate of Arts', 'associate'], ['High School Diploma', 'highSchool'],
    ['Certificate', 'other'], ['', 'other'],
  ])('%s → %s', (name, degree) => {
    expect(degreeOf(name)).toBe(degree);
  });
});

describe('importLinkedIn', () => {
  it('proposes basics, history, education and skills, and counts the rows it could not read', async () => {
    const files = await readExport(await exportZip());
    expect([...files.keys()].sort()).not.toContain('messages.csv');
    const brooklyn = { id: 7, name: 'Brooklyn', kind: 'borough' as const, path: ['New York City', 'New York', 'United States'] };
    const result = await importLinkedIn(files, async (raw) => (raw.startsWith('Brooklyn') ? brooklyn : null));
    expect(result.basics).toEqual({
      fullName: 'Robin Quill', email: 'robin.quill@example.com', phone: '555-0142', linkedinUrl: null, githubUrl: null,
    });
    expect(result.workHistory).toEqual([
      { company: 'Lanternfish Labs', title: 'Senior Engineer', startDate: '2022-03-01', endDate: null },
      { company: 'Pebble Freight', title: 'Engineer', startDate: '2019-01-01', endDate: '2022-02-01' },
    ]);
    expect(result.education).toEqual([
      { school: 'Northfield State University', degree: 'bachelor', fieldOfStudy: null, startDate: '2014-01-01', endDate: '2018-01-01', gpa: null },
      { school: 'Harbor Night School', degree: 'other', fieldOfStudy: null, startDate: '2019-09-01', endDate: '2020-06-01', gpa: null },
    ]);
    expect(result.skills).toEqual([{ name: 'TypeScript', years: null }, { name: 'PostgreSQL', years: null }]);
    expect(result).toMatchObject({ homeLocation: brooklyn, dropped: 2, truncated: false });
  });

  it('leaves the home location empty when the place does not resolve', async () => {
    const files = await readExport(await exportZip());
    expect((await importLinkedIn(files, async () => null)).homeLocation).toBeNull();
  });
});

describe('readExport', () => {
  it('refuses a non-ZIP, a ZIP without Profile.csv, and a file that unzips too large', async () => {
    await expect(readExport(Buffer.from('not a zip'))).rejects.toMatchObject({ statusCode: 400 });
    const rest: Record<string, string> = { ...exportCsvs };
    delete rest['Profile.csv'];
    await expect(readExport(await exportZip(rest))).rejects.toMatchObject({ statusCode: 400 });
    const bomb = { ...exportCsvs, 'Skills.csv': `Name\n${'x'.repeat(maxEntryBytes + 1)}\n` };
    await expect(readExport(await exportZip(bomb))).rejects.toMatchObject({ statusCode: 413 });
  });
});
