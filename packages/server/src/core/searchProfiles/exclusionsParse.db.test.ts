import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { companies, companySizes, markets, skills, sources } from '../../db/schema/index.js';
import type { LlmRequest } from '../../llm/llm.js';
import { createTestApp, resetDb, type TestApp } from '../testApp.js';
import { parseNamesReply } from './exclusionsParse.js';
import { companyRow } from '../../db/companies.js';

// Fake model: returns whatever the test sets and records each request.
const llm = {
  reply: '{}',
  down: false,
  requests: [] as LlmRequest[],
  async generate(request: LlmRequest) {
    this.requests.push(request);
    if (this.down) throw new Error('connect ECONNREFUSED');
    return this.reply;
  },
};

let t: TestApp;
let profileId: number;
beforeAll(async () => {
  t = await createTestApp({ llm });
});
beforeEach(async () => {
  await resetDb(t.db);
  llm.reply = '{}';
  llm.down = false;
  llm.requests = [];
  const res = await t.app.inject({
    method: 'POST', url: '/api/v1/search-profiles', payload: { name: 'SWE', salaryFloor: 1 },
  });
  profileId = res.json().id;
});
afterAll(() => t.close());

const parse = (text: string, id = profileId) =>
  t.app.inject({ method: 'POST', url: `/api/v1/search-profiles/${id}/exclusions/parse`, payload: { text } });

const idByName = async (table: typeof markets | typeof sources | typeof skills, name: string) =>
  (await t.db.select().from(table).where(eq(table.name, name)))[0]!.id;

describe('parseNamesReply', () => {
  it('keeps only non-empty strings and empties lists that are missing or wrong', () => {
    const parsed = parseNamesReply(JSON.stringify({
      keywords: ['on-call', '', 42, ' web3 '], companies: 'Acme', markets: ['Crypto'],
    }));
    expect(parsed).toEqual({
      keywords: ['on-call', 'web3'], companies: [], skills: [], markets: ['Crypto'],
      companySizes: [], sources: [],
    });
  });

  it('rejects non-JSON and non-object replies with a 502', () => {
    for (const bad of ['Here you go:', '[]', '"crypto"']) {
      expect(() => parseNamesReply(bad)).toThrow(expect.objectContaining({ statusCode: 502 }));
    }
  });
});

describe('POST /search-profiles/:id/exclusions/parse', () => {
  it('maps names to ids, turns unknown companies and skills into keywords, and saves nothing', async () => {
    const [acme] = await t.db.insert(companies).values(companyRow('Acme Corp')).returning();
    const [enterprise] = await t.db.select().from(companySizes).where(eq(companySizes.label, 'Enterprise'));
    llm.reply = JSON.stringify({
      keywords: ['on-call'],
      companies: ['acme corp', 'Coinbase'],
      skills: ['php', 'Go'],
      markets: ['crypto', 'Pharma'],
      companySizes: ['Enterprise'],
      sources: ['LinkedIn', 'Monster'],
    });

    const res = await parse('No crypto, no on-call, never Acme Corp or Coinbase, no PHP, no Go...');
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({
      keywords: ['on-call', 'Coinbase', 'php'],
      companies: [{ id: acme!.id, name: 'Acme Corp' }],
      skills: [{ id: await idByName(skills, 'Go'), name: 'Go' }],
      markets: [{ id: await idByName(markets, 'Crypto'), name: 'Crypto' }],
      companySizes: [{ id: enterprise!.id, name: 'Enterprise' }],
      sources: [{ id: await idByName(sources, 'LinkedIn'), name: 'LinkedIn' }],
    });

    const prompt = llm.requests[0]!;
    expect(prompt).toMatchObject({ json: true, temperature: 0 });
    expect(prompt.system).toContain('Gambling');
    expect(prompt.prompt).toContain('never Acme Corp');

    const detail = await t.app.inject({ method: 'GET', url: `/api/v1/search-profiles/${profileId}` });
    expect(detail.json().exclusions.keywords).toEqual([]);
  });

  it('returns 502 when the model is down, 404 for unknown profiles, 400 for empty text', async () => {
    llm.down = true;
    expect((await parse('no crypto')).statusCode).toBe(502);
    expect((await parse('no crypto', 999999)).statusCode).toBe(404);
    expect((await parse('   ')).statusCode).toBe(400);
  });
});
