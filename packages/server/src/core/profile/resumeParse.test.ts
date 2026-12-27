import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import { extractResumeText, maxResumeChars, parseLlmReply, resumePrompt } from './resumeParse.js';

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
  it('accepts a reply that matches the schema', () => {
    expect(parseLlmReply(JSON.stringify(reply))).toEqual(reply);
  });

  it('treats empty strings as unknown', () => {
    const blanks = { ...reply, basics: { ...reply.basics, email: '', githubUrl: '' } };
    const parsed = parseLlmReply(JSON.stringify(blanks));
    expect(parsed.basics).toMatchObject({ email: null, githubUrl: null });
  });

  it('rejects non-JSON and replies that break the schema with a 502', () => {
    expect(() => parseLlmReply('Sure! Here is the JSON')).toThrow(expect.objectContaining({ statusCode: 502 }));
    const badDate = { ...reply, workHistory: [{ ...reply.workHistory[0], startDate: 'March 2021' }] };
    expect(() => parseLlmReply(JSON.stringify(badDate))).toThrow(expect.objectContaining({ statusCode: 502 }));
  });
});
