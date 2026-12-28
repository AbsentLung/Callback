import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  applicationDrafts, applications, companies, jobs, locations, matches, searchProfiles, sources, userAnswers,
  userQuestions, users, userWorkHistory,
} from '../../db/schema/index.js';
import type { LlmRequest } from '../../llm/llm.js';
import { normalizeQuestion } from '../answers/normalize.js';
import { createTestApp, resetDb, type TestApp, testServiceToken } from '../testApp.js';
import { companyRow } from '../../db/companies.js';

// Fake model: replies with whatever the test sets and records each request.
const llm = {
  reply: (_req: LlmRequest): string => JSON.stringify({ answers: [] }),
  down: false,
  requests: [] as LlmRequest[],
  async generate(req: LlmRequest) {
    this.requests.push(req);
    if (this.down) throw new Error('connect ECONNREFUSED');
    return this.reply(req);
  },
};

let t: TestApp;
let appId: number;
beforeAll(async () => {
  t = await createTestApp({ llm });
});
beforeEach(async () => {
  await resetDb(t.db);
  llm.reply = () => JSON.stringify({ answers: [] });
  llm.down = false;
  llm.requests = [];
  const [p] = await t.db.insert(searchProfiles).values({ userId: t.userId, name: 'SWE', salaryFloor: 1 }).returning();
  const [c] = await t.db.insert(companies).values(companyRow('Acme')).returning();
  const [s] = await t.db.select().from(sources).limit(1);
  const [j] = await t.db.insert(jobs).values({
    companyId: c!.id, sourceId: s!.id, externalId: 'e', url: 'https://x', title: 'SWE', titleKey: 'swe', raw: {},
  }).returning();
  const [m] = await t.db.insert(matches).values({ searchProfileId: p!.id, jobId: j!.id, score: 1 }).returning();
  const [a] = await t.db.insert(applications).values({
    matchId: m!.id, mode: 'A', resumeKey: 'r', title: 'SWE', companyName: 'Acme', url: 'https://x', workSetup: 'remote',
  }).returning();
  appId = a!.id;
});
afterAll(() => t.close());

const draft = async (questions: { question: string; options?: string[]; required?: boolean }[]) => {
  const res = await t.app.inject({
    method: 'POST', url: `/api/v1/internal/applications/${appId}/draft-answers`,
    headers: { authorization: `Bearer ${testServiceToken}` }, payload: { questions },
  });
  return res;
};
const bank = (question: string, answer: string, approved = true) =>
  t.db.insert(userAnswers).values({ userId: t.userId, question, answer, approved }).returning();
const stored = () => t.db.select().from(applicationDrafts).where(eq(applicationDrafts.applicationId, appId));
const llmSays = (answers: { index: number; answer: string | null; confidence: 'medium' | 'low' }[]) => {
  llm.reply = () => JSON.stringify({ answers });
};

describe('normalizeQuestion', () => {
  it('ignores case, whitespace and punctuation', () => {
    expect(normalizeQuestion('  Are you   authorized to work in the U.S.? ')).toBe('are you authorized to work in the us');
  });
});

describe('POST /internal/applications/:id/draft-answers', () => {
  it('reuses a saved answer word for word on a normalized exact match, without the model', async () => {
    const [saved] = await bank('What is your GitHub username?', 'joey-b');
    const res = await draft([{ question: 'what is your  GitHub username' }]);
    expect(res.json().answers).toEqual([{
      question: 'what is your  GitHub username', answer: 'joey-b',
      source: 'answerBank', confidence: 'high',
    }]);
    expect(llm.requests).toHaveLength(0);
    expect((await stored())[0]).toMatchObject({ source: 'answerBank', saveToBank: false });
    const [row] = await t.db.select().from(userAnswers).where(eq(userAnswers.id, saved!.id));
    expect(row!.firstUsedAt).not.toBeNull();
  });

  it('sends similar saved answers to the model as examples, never reusing them as-is', async () => {
    await bank('Why do you want to work at a startup?', 'I like small teams that ship weekly.');
    await bank('Why do you want to work at Acme startup?', 'Draft only', false);
    llmSays([{ index: 0, answer: 'Your API is the one I use most.', confidence: 'medium' }]);
    const res = await draft([{ question: 'Why do you want to work at Acme?' }]);

    expect(res.json().answers[0]).toMatchObject({ answer: 'Your API is the one I use most.', source: 'llm', confidence: 'medium' });
    expect(llm.requests[0]!.prompt).toContain('Example A: I like small teams that ship weekly.');
    expect(llm.requests[0]!.prompt).not.toContain('Draft only');
    expect((await stored())[0]).toMatchObject({ source: 'llm', saveToBank: true });
  });

  it('gives the model work history but never salary or EEO answers', async () => {
    await t.db.insert(userWorkHistory).values({ userId: t.userId, company: 'Initech', title: 'Engineer', startDate: '2020-01-01' });
    await t.db.insert(userQuestions).values({ userId: t.userId, desiredSalary: 987654, gender: 'declined' });
    await draft([{ question: 'Describe your last role' }]);
    expect(llm.requests[0]!.prompt).toContain('Engineer at Initech');
    expect(llm.requests[0]!.prompt).not.toContain('987654');
    expect(llm.requests[0]!.prompt).not.toContain('declined');
  });

  it('keeps select answers to the options and marks the rest Needs you', async () => {
    await bank('Are you comfortable being on call?', 'yes');
    llmSays([
      { index: 0, answer: 'Maybe later', confidence: 'medium' },
      { index: 1, answer: null, confidence: 'low' },
    ]);
    const res = await draft([
      { question: 'Are you comfortable being on call?', options: ['Yes', 'No'] },
      { question: 'Pick a shift', options: ['Day', 'Night'] },
      { question: 'Favorite color?' },
    ]);
    expect(res.json().answers).toEqual([
      { question: 'Are you comfortable being on call?', answer: 'Yes', source: 'answerBank', confidence: 'high' },
      { question: 'Pick a shift', answer: null, source: null, confidence: 'low' },
      { question: 'Favorite color?', answer: null, source: null, confidence: 'low' },
    ]);
    expect((await stored()).filter((d) => d.answer === null)).toHaveLength(2);
  });

  it('marks everything Needs you when the model is down, instead of failing', async () => {
    llm.down = true;
    const res = await draft([{ question: 'Why us?' }]);
    expect(res.statusCode).toBe(200);
    expect(res.json().answers[0]).toEqual({ question: 'Why us?', answer: null, source: null, confidence: 'low' });
  });

  it('on a repeat call, returns existing drafts unchanged and inserts only new questions', async () => {
    llmSays([{ index: 0, answer: 'First draft', confidence: 'medium' }]);
    await draft([{ question: 'Why us?' }, { question: 'why us' }]);
    expect(await stored()).toHaveLength(1);

    await bank('Why us?', 'A saved answer that came later');
    llmSays([{ index: 0, answer: 'Platform', confidence: 'medium' }]);
    const res = await draft([{ question: 'Why us?' }, { question: 'Preferred team?' }]);
    expect(res.json().answers.map((a: { answer: string }) => a.answer)).toEqual(['First draft', 'Platform']);
    expect(await stored()).toHaveLength(2);
    expect(llm.requests.at(-1)!.prompt).not.toContain('0. Why us?');
  });

  it('stores whether each question is required, optional when left out', async () => {
    await draft([{ question: 'Gender', required: false }, { question: 'Last name', required: true }, { question: 'Phone' }]);
    expect((await stored()).sort((a, b) => a.id - b.id).map((d) => [d.question, d.required])).toEqual([
      ['Gender', false], ['Last name', true], ['Phone', false],
    ]);
  });

  it('refuses an attempt that already ended', async () => {
    await t.db.update(applications).set({ endedAt: new Date(), error: 'x' }).where(eq(applications.id, appId));
    expect((await draft([{ question: 'Q?' }])).statusCode).toBe(409);
  });

  it('answers personal facts only from saved facts, never the model or a similar saved answer', async () => {
    await t.db.insert(userQuestions).values({ userId: t.userId, desiredSalary: 185000, workAuthorized: true, gender: 'female' });
    await bank('What are your salary expectations?', 'Whatever is fair');
    llmSays([{ index: 0, answer: 'I led the payments rewrite.', confidence: 'medium' }]);
    const res = await draft([
      { question: 'What are your salary expectations?' },
      { question: 'Are you legally authorized to work in the US?', options: ['Yes', 'No'] },
      { question: 'Will you require visa sponsorship?' },
      { question: 'Veteran status', options: ['I am a protected veteran', 'I am not a protected veteran'] },
      { question: 'Gender', options: ['Male', 'Female'] },
      { question: 'Describe a project you led' },
    ]);
    expect(res.json().answers).toEqual([
      { question: 'What are your salary expectations?', answer: '185000', source: 'answerBank', confidence: 'high' },
      { question: 'Are you legally authorized to work in the US?', answer: 'Yes', source: 'answerBank', confidence: 'high' },
      { question: 'Will you require visa sponsorship?', answer: null, source: null, confidence: 'low' },
      { question: 'Veteran status', answer: null, source: null, confidence: 'low' },
      { question: 'Gender', answer: 'Female', source: 'answerBank', confidence: 'high' },
      { question: 'Describe a project you led', answer: 'I led the payments rewrite.', source: 'llm', confidence: 'medium' },
    ]);
    const prompt = llm.requests[0]!.prompt;
    expect(llm.requests).toHaveLength(1);
    expect(prompt).toContain('0. Describe a project you led');
    for (const fact of ['salary', 'sponsorship', 'Veteran', 'Gender', 'authorized']) expect(prompt).not.toContain(fact);
    expect(llm.requests[0]!.system).toMatch(/Never guess a personal fact/);
    const [saved] = await t.db.select().from(userAnswers);
    expect(saved!.firstUsedAt).toBeNull();
    expect((await stored()).filter((d) => d.saveToBank).map((d) => d.question)).toEqual(['Describe a project you led']);
  });

  it('leaves EEO questions with no saved answer blank, without asking the model', async () => {
    const res = await draft([{ question: 'Disability status' }, { question: 'Race/Ethnicity' }]);
    expect(res.json().answers.map((a: { answer: string | null }) => a.answer)).toEqual([null, null]);
    expect(llm.requests).toHaveLength(0);
  });

  it('uses an exact saved answer for an unset fact, but never a similar one or the model', async () => {
    await t.db.insert(userQuestions).values({ userId: t.userId, desiredSalary: 185000, gender: 'female' });
    await bank('What is your notice period?', 'Two weeks');
    await bank('What is your earliest possible start date?', 'March 1');
    const res = await draft([
      { question: 'What is your notice period?' },
      { question: 'When can you start?' },
      { question: 'What is your current salary?' },
      { question: 'What are your pronouns?' },
      { question: 'Are you authorized to work in Canada?', options: ['Yes', 'No'] },
    ]);
    expect(res.json().answers.map((a: { answer: string | null }) => a.answer)).toEqual(['Two weeks', null, null, null, null]);
    expect(llm.requests).toHaveLength(0);
  });

  it('never sends citizenship to the model: an exact saved answer or Needs you', async () => {
    await t.db.insert(userQuestions).values({ userId: t.userId, workAuthorized: true, needsSponsorship: false });
    const first = await draft([{ question: 'Are you a US citizen?', options: ['Yes', 'No'] }]);
    expect(first.json().answers[0]).toEqual({ question: 'Are you a US citizen?', answer: null, source: null, confidence: 'low' });
    await bank('Citizenship status', 'Permanent resident');
    const second = await draft([{ question: 'Citizenship status' }]);
    expect(second.json().answers[0].answer).toBe('Permanent resident');
    expect(llm.requests).toHaveLength(0);
  });

  it('answers commute from canCommute only for no place or a place near home', async () => {
    const [brooklyn] = await t.db.select().from(locations).where(eq(locations.name, 'Brooklyn'));
    await t.db.update(users).set({ homeLocationId: brooklyn!.id }).where(eq(users.id, t.userId));
    await t.db.insert(userQuestions).values({ userId: t.userId, canCommute: true });
    await bank('Can you commute to our Berlin office?', 'No');
    const res = await draft([
      { question: 'Are you able to commute to the office 3 days a week?' },
      { question: 'Can you commute to our Manhattan office?', options: ['Yes', 'No'] },
      { question: 'Can you commute to our New York office?', options: ['Yes', 'No'] },
      { question: 'Can you commute to our Austin office?', options: ['Yes', 'No'] },
      { question: 'Can you commute to our San Francisco office?' },
      { question: 'Can you commute to our Berlin office?' },
    ]);
    expect(res.json().answers.map((a: { answer: string | null }) => a.answer)).toEqual(['Yes', 'Yes', 'Yes', null, null, 'No']);
    expect(llm.requests).toHaveLength(0);
  });

  it('sends look-alike technical questions to the model as ordinary questions', async () => {
    llmSays([{ index: 0, answer: 'A lock ordering bug in our job queue.', confidence: 'medium' }]);
    const res = await draft([{ question: 'Describe a race condition you fixed' }]);
    expect(res.json().answers[0].source).toBe('llm');
  });

  it('fills contact details from the user, never the model; unset ones are Needs you', async () => {
    const [brooklyn] = await t.db.select().from(locations).where(eq(locations.name, 'Brooklyn'));
    await t.db.update(users).set({
      fullName: 'Sam Rivera', phone: '555-0100', linkedinUrl: 'https://linkedin.com/in/sam', homeLocationId: brooklyn!.id,
      githubUrl: null,
    }).where(eq(users.id, t.userId));
    const res = await draft([
      { question: 'First name' }, { question: 'Last name' }, { question: 'Email' }, { question: 'Phone' },
      { question: 'LinkedIn Profile' }, { question: 'GitHub URL' }, { question: 'Location (City)' },
    ]);
    const [u] = await t.db.select().from(users).where(eq(users.id, t.userId));
    expect(res.json().answers.map((a: { answer: string | null }) => a.answer)).toEqual([
      'Sam', 'Rivera', u!.email, '555-0100', 'https://linkedin.com/in/sam', null, 'Brooklyn, New York',
    ]);
    expect(res.json().answers[0]).toMatchObject({ source: 'answerBank', confidence: 'high' });
    expect(llm.requests).toHaveLength(0);
  });

  it('uses an exact saved answer for an unset contact field', async () => {
    await bank('GitHub URL', 'https://github.com/sam');
    expect((await draft([{ question: 'GitHub URL' }])).json().answers[0].answer).toBe('https://github.com/sam');
  });

  it('rewrites a sloppy answer once and keeps the clean rewrite', async () => {
    const replies = [
      [{ index: 0, answer: 'As a passionate engineer, I am thrilled to apply.', confidence: 'medium' }],
      [{ index: 0, answer: 'I use your API at work every day.', confidence: 'medium' }],
    ];
    llm.reply = () => JSON.stringify({ answers: replies.shift() });
    const res = await draft([{ question: 'Why us?' }]);
    expect(res.json().answers[0]).toMatchObject({ answer: 'I use your API at work every day.', source: 'llm' });
    expect(llm.requests).toHaveLength(2);
    expect(llm.requests[1]!.prompt).toMatch(/Problems: uses "thrilled"; starts with a generic opener/);
  });

  it('gives up after one rewrite: still sloppy, or the rewrite fails, becomes Needs you', async () => {
    llmSays([
      { index: 0, answer: 'I would love to delve into this.', confidence: 'medium' },
      { index: 1, answer: 'I fixed a lock ordering bug.', confidence: 'medium' },
    ]);
    const res = await draft([{ question: 'Why us?' }, { question: 'Hardest bug?' }]);
    expect(res.json().answers.map((a: { answer: string | null }) => a.answer)).toEqual([null, 'I fixed a lock ordering bug.']);
    expect(llm.requests).toHaveLength(2);

    let calls = 0;
    llm.reply = () => (++calls === 1 ? JSON.stringify({ answers: [{ index: 0, answer: 'Thrilled!', confidence: 'medium' }] }) : 'not json');
    expect((await draft([{ question: 'Why now?' }])).json().answers[0].answer).toBeNull();
  });

  it('doesn’t check or rewrite option answers', async () => {
    llmSays([{ index: 0, answer: 'Synergy', confidence: 'medium' }]);
    const res = await draft([{ question: 'Pick a value', options: ['Synergy', 'Focus'] }]);
    expect(res.json().answers[0].answer).toBe('Synergy');
    expect(llm.requests).toHaveLength(1);
  });
});
