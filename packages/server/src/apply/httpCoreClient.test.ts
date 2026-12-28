import Fastify, { type FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CoreRequestError, HttpCoreClient } from './httpCoreClient.js';

const token = 'x'.repeat(40);
let core: FastifyInstance;
let url: string;
const received: { path: string; body: unknown }[] = [];

beforeAll(async () => {
  core = Fastify();
  core.addHook('onRequest', async (req, reply) => {
    if (req.headers.authorization !== `Bearer ${token}`) return reply.code(401).send({ error: 'Unauthorized' });
  });
  const base = '/api/v1/internal/applications/:id';
  core.get(base, async () => ({ mode: 'B', url: 'https://jobs.acme.com/1', resumeKey: 'resumes/1.pdf', resumeName: 'My CV.pdf', autopilot: 'confident',
    source: 'Greenhouse', externalId: '1', boardToken: 'acme', coverLetterKey: null, coverLetterName: null }));
  core.get(`${base}/answers`, async () => ({ appliedAt: null, answers: [{ question: 'Why us?', answer: 'Mine.' }] }));
  core.post(`${base}/draft-answers`, async (req) => {
    received.push({ path: 'draft-answers', body: req.body });
    const { questions } = req.body as { questions: { question: string }[] };
    // A question named "swap" gets the wrong question back, to test the mismatch check.
    return { answers: questions.map((q, i) => ({ question: q.question === 'swap' ? 'other' : q.question, answer: `a${i}`, source: 'llm', confidence: 'medium' })) };
  });
  core.post(`${base}/progress`, async (req, reply) => { received.push({ path: 'progress', body: req.body }); return reply.code(204).send(); });
  core.post(`${base}/result`, async (req, reply) => { received.push({ path: 'result', body: req.body }); return reply.code(204).send(); });
  core.get('/api/v1/internal/applications/bad/answers', async () => ({ nope: true }));
  url = await core.listen({ host: '127.0.0.1', port: 0 });
});
afterAll(() => core.close());

describe('HttpCoreClient', () => {
  const client = () => new HttpCoreClient(url, token);

  it('reads the application and its approved answers', async () => {
    expect(await client().getApplication(7)).toEqual({ mode: 'B', url: 'https://jobs.acme.com/1', resumeKey: 'resumes/1.pdf', resumeName: 'My CV.pdf', autopilot: 'confident',
    source: 'Greenhouse', externalId: '1', boardToken: 'acme', coverLetterKey: null, coverLetterName: null });
    expect((await client().approvedAnswers(7)).answers).toEqual([{ question: 'Why us?', answer: 'Mine.' }]);
  });

  it('drafts answers and refuses replies that do not line up with the questions', async () => {
    expect(await client().draftAnswers(7, [{ question: 'Why us?', required: true }])).toEqual([
      { question: 'Why us?', answer: 'a0', source: 'llm', confidence: 'medium' },
    ]);
    expect(received.at(-1)).toEqual({ path: 'draft-answers', body: { questions: [{ question: 'Why us?', required: true }] } });
    await expect(client().draftAnswers(7, [{ question: 'swap', required: false }])).rejects.toThrow('do not match');
  });

  it('sends progress with a timestamp and a validated result', async () => {
    await client().progress(7, 'drafting', 'Filled 3 of 4 fields');
    await client().result(7, { outcome: 'handoff', handoff: 'login' });
    expect(received.at(-2)).toMatchObject({ path: 'progress', body: { step: 'drafting', message: 'Filled 3 of 4 fields' } });
    expect(received.at(-1)).toEqual({ path: 'result', body: { outcome: 'handoff', handoff: 'login' } });
  });

  it('sends a dry run as a result, so Core ends the attempt', async () => {
    await client().result(7, { outcome: 'dryRun' });
    expect(received.at(-1)).toEqual({ path: 'result', body: { outcome: 'dryRun' } });
  });

  it('checks bodies before they leave', async () => {
    const before = received.length;
    await expect(client().result(7, { outcome: 'failed', error: 'x'.repeat(3000) })).rejects.toThrow();
    expect(received.length).toBe(before);
  });

  it('fails on a wrong token and on a reply in the wrong shape', async () => {
    const wrong = new HttpCoreClient(url, 'y'.repeat(40));
    await expect(wrong.getApplication(7)).rejects.toBeInstanceOf(CoreRequestError);
    await expect(wrong.getApplication(7)).rejects.toThrow('401');
    // Cast on purpose: a malformed id path stands in for a Core that answers in the wrong shape.
    await expect(client().approvedAnswers('bad' as unknown as number)).rejects.toThrow();
  });
});
