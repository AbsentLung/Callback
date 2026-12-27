import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import {
  extractResumeText, maxResumeChars, parseLlmReply, parseResumeText, resumePrompt,
} from './resumeParse.js';

const fixture = async (name: string) =>
  new Uint8Array(await readFile(new URL(`./fixtures/${name}`, import.meta.url)));

const reply = {
  basics: { fullName: 'Sam Rivera', email: 'sam@example.com', phone: null, linkedinUrl: null, githubUrl: null },
  skills: [{ name: 'TypeScript', years: 5 }],
  workHistory: [{ company: 'Acme Corp', title: 'Senior Engineer', startDate: '2021-03-01', endDate: null }],
  education: [],
};

describe('extractResumeText', () => {
  it('reads text from a real PDF and DOCX', async () => {
    for (const [name, kind] of [['resume.pdf', 'pdf'], ['resume.docx', 'docx']] as const) {
      const text = await extractResumeText(await fixture(name), kind);
      expect(text).toContain('Sam Rivera');
      expect(text).toContain('Acme Corp, Senior Engineer');
    }
  });

  it('turns a corrupt file into a 422', async () => {
    const broken = new TextEncoder().encode('%PDF-1.4 not really a pdf');
    await expect(extractResumeText(broken, 'pdf')).rejects.toMatchObject({ statusCode: 422 });
  });
});

describe('resumePrompt', () => {
  it('caps the resume text sent to the model', () => {
    const prompt = resumePrompt('x'.repeat(maxResumeChars * 2));
    expect(prompt.match(/x/g)).toHaveLength(maxResumeChars);
  });
});

describe('parseLlmReply', () => {
  const job = reply.workHistory[0]!;
  const school = {
    school: 'State U', degree: 'bachelor', fieldOfStudy: null, startDate: null,
    endDate: '2016-05-01', gpa: null,
  };

  it('accepts a reply that matches the schema', () => {
    expect(parseLlmReply(JSON.stringify(reply))).toEqual({ ...reply, dropped: 0 });
  });

  it('treats empty strings as unknown', () => {
    const blanks = { ...reply, basics: { ...reply.basics, email: '', githubUrl: '' } };
    expect(parseLlmReply(JSON.stringify(blanks)).basics).toMatchObject({ email: null, githubUrl: null });
  });

  it('drops only the bad entries and counts them', () => {
    const messy = {
      ...reply,
      skills: [{ name: 'Go', years: 3 }, { name: '', years: 1 }],
      workHistory: [job, { ...job, company: 'Old Co', endDate: 'Present' }],
      education: [school, { ...school, degree: 'BSc' }],
    };
    const parsed = parseLlmReply(JSON.stringify(messy));
    expect(parsed.skills).toEqual([{ name: 'Go', years: 3 }]);
    expect(parsed.workHistory).toEqual([job]);
    expect(parsed.education).toEqual([school]);
    expect(parsed.dropped).toBe(3);
  });

  it('clears a malformed basics field and tolerates missing lists', () => {
    const parsed = parseLlmReply(JSON.stringify({ basics: { fullName: 'Sam', email: 'not-an-email' } }));
    expect(parsed).toEqual({
      basics: { fullName: 'Sam', email: null, phone: null, linkedinUrl: null, githubUrl: null },
      skills: [], workHistory: [], education: [], dropped: 0,
    });
  });

  it('rejects non-JSON and non-object replies with a 502', () => {
    for (const bad of ['Sure! Here is the JSON', '[1, 2]', 'null']) {
      expect(() => parseLlmReply(bad)).toThrow(expect.objectContaining({ statusCode: 502 }));
    }
  });
});

describe('parseResumeText', () => {
  const llm = { generate: async () => JSON.stringify(reply) };

  it('flags truncated only when the cap cut the text', async () => {
    expect((await parseResumeText(llm, 'short resume')).truncated).toBe(false);
    expect((await parseResumeText(llm, 'x'.repeat(maxResumeChars))).truncated).toBe(false);
    expect((await parseResumeText(llm, 'x'.repeat(maxResumeChars + 1))).truncated).toBe(true);
  });
});
