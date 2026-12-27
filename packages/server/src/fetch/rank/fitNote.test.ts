import { describe, expect, it } from 'vitest';
import { type FitNoteFacts, fitNotePrompt, parseFitNote } from './fitNote.js';

const facts: FitNoteFacts = {
  profileName: 'Senior SWE', wantedTitles: ['Senior Software Engineer'], salaryFloor: 150_000,
  setups: ['remote', 'hybrid'], userYears: 8.6, userSkills: ['TypeScript', 'PostgreSQL'],
  jobTitle: 'Senior Backend Engineer', companyName: 'GitLab', level: 'senior', minYears: 5,
  pay: 'USD 168,000–285,600 a year', workSetup: 'remote', places: ['United States (remote)'],
  description: 'x'.repeat(5000),
};

describe('fitNotePrompt', () => {
  it('states the search, the person and the job, and cuts the description', () => {
    const prompt = fitNotePrompt(facts);
    expect(prompt).toContain('pay floor $150,000');
    expect(prompt).toContain('8 years of experience; skills TypeScript, PostgreSQL');
    expect(prompt).toContain('Senior Backend Engineer at GitLab. Level senior. Needs 5+ years.');
    expect(prompt).toContain('Places United States (remote)');
    expect(prompt.length).toBeLessThan(2600);
  });

  it('says so when things are missing', () => {
    const prompt = fitNotePrompt({ ...facts, wantedTitles: [], userYears: null, userSkills: [], minYears: null, pay: null, places: [] });
    expect(prompt).toContain('titles any');
    expect(prompt).toContain('unknown years');
    expect(prompt).toContain('Needs unstated years');
    expect(prompt).toContain('Pay not listed');
  });
});

describe('parseFitNote', () => {
  const reply = (note: string, fits = true) => JSON.stringify({ fits, note });

  it('keeps a plain one-line note', () => {
    expect(parseFitNote(reply('Strong TypeScript match, remote in the US, pay clears your floor.')))
      .toBe('Strong TypeScript match, remote in the US, pay clears your floor.');
  });

  it('turns em dashes into commas and flattens line breaks', () => {
    expect(parseFitNote(reply('Good level match — but it wants\nGo, which you lack.')))
      .toBe('Good level match, but it wants Go, which you lack.');
  });

  it.each([
    ['not json'],
    [JSON.stringify({ note: 'missing fits field here' })],
    [reply('Too short')],
    [reply('An exciting opportunity to grow.')],
    [reply('You would be thrilled here, it wants Go.')],
    [reply('Great pay!')],
    [reply('x'.repeat(201))],
  ])('drops an unusable reply: %s', (r) => {
    expect(parseFitNote(r)).toBeNull();
  });
});
