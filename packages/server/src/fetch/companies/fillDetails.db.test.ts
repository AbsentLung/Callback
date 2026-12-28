import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { resetDb } from '../../core/testApp.js';
import { createDb } from '../../db/client.js';
import { companyRow } from '../../db/companies.js';
import { companies, companyMarkets, companySizes, jobs, markets, searchProfiles, sources, spExcMarkets } from '../../db/schema/index.js';
import { testDatabaseUrl } from '../../db/testDb.js';
import type { LlmProvider, LlmRequest } from '../../llm/llm.js';
import { loadScoringInput } from '../rank/loadContext.js';
import type { Log } from '../run/log.js';
import { fillCompanyDetails } from './fillDetails.js';

const { db, pool } = createDb(testDatabaseUrl);
const now = new Date(Date.UTC(2026, 11, 28, 10));
const log: Log = () => {};

// Fake model: answers from the posting's first line, and fails on "Down".
const asked: string[] = [];
const llm: LlmProvider = {
  async generate(req: LlmRequest) {
    const title = req.prompt.split('\n')[1]!;
    asked.push(title);
    if (title.startsWith('Down')) throw new Error('Ollama timeout');
    if (title === 'Payments') {
      return JSON.stringify({ markets: [{ name: 'Fintech', quote: 'payments for banks' }], size: { label: 'Small', quote: 'team of 40' } });
    }
    if (title === 'Garbled') return 'sorry, I cannot';
    return JSON.stringify({ markets: [], size: 'unknown' });
  },
};

let userId = 0;
const ids: Record<string, number> = {};
async function company(name: string, title: string, extra: { closed?: boolean; sizeId?: number } = {}) {
  const [c] = await db.insert(companies).values({ ...companyRow(name), companySizeId: extra.sizeId ?? null }).returning();
  const [s] = await db.select().from(sources).where(eq(sources.name, 'Remotive'));
  await db.insert(jobs).values({
    companyId: c!.id, sourceId: s!.id, externalId: name, url: 'https://x.example', title, titleKey: title.toLowerCase(),
    summary: 'We do payments for banks with a team of 40.', raw: {}, closedAt: extra.closed ? now : null,
  });
  ids[name] = c!.id;
}
const row = async (name: string) => (await db.select().from(companies).where(eq(companies.id, ids[name]!)))[0]!;
const marketsOf = async (name: string) =>
  (await db.select({ name: markets.name }).from(companyMarkets).innerJoin(markets, eq(markets.id, companyMarkets.marketId))
    .where(eq(companyMarkets.companyId, ids[name]!))).map((m) => m.name);
const sizeId = async (label: string) => (await db.select().from(companySizes).where(eq(companySizes.label, label)))[0]!.id;

describe('fillCompanyDetails (fake LLM)', () => {
  beforeAll(async () => {
    userId = await resetDb(db);
    await company('PayCo', 'Payments');
    await company('BigCo', 'Payments', { sizeId: await sizeId('Enterprise') });
    await company('Quiet', 'Engineer');
    await company('Mumble', 'Garbled');
    await company('Shut', 'Payments', { closed: true });
  });
  afterAll(() => pool.end());

  it('stores what the posting says, leaves the rest empty, and keeps a size already set', async () => {
    expect(await fillCompanyDetails(db, llm, log, now)).toEqual({ checked: 4, failed: 0, stoppedEarly: false });
    expect(await marketsOf('PayCo')).toEqual(['Fintech']);
    expect((await row('PayCo')).companySizeId).toBe(await sizeId('Small'));
    expect((await row('BigCo')).companySizeId).toBe(await sizeId('Enterprise'));
    expect(await marketsOf('Quiet')).toEqual([]);
    expect((await row('Quiet')).companySizeId).toBeNull();
    // An unusable reply is checked with nothing found; a company with no open job isn't asked.
    expect((await row('Mumble')).detailsCheckedAt).toEqual(now);
    expect((await row('Shut')).detailsCheckedAt).toBeNull();
  });

  it('asks about a checked company only once', async () => {
    asked.length = 0;
    expect(await fillCompanyDetails(db, llm, log, now)).toEqual({ checked: 0, failed: 0, stoppedEarly: false });
    expect(asked).toEqual([]);
  });

  it('stops after 3 failed calls in a row and leaves those companies for the next run', async () => {
    for (const n of [1, 2, 3, 4]) await company(`Down${n}`, `Down ${n}`);
    asked.length = 0;
    expect(await fillCompanyDetails(db, llm, log, now)).toEqual({ checked: 0, failed: 3, stoppedEarly: true });
    expect(asked).toEqual(['Down 1', 'Down 2', 'Down 3']);
    expect((await row('Down1')).detailsCheckedAt).toBeNull();
  });

  it('feeds the company markets to scoring, for the markets dealbreaker', async () => {
    const [p] = await db.insert(searchProfiles).values({ userId, name: 'No fintech', salaryFloor: 0 }).returning();
    const [fintech] = await db.select().from(markets).where(eq(markets.name, 'Fintech'));
    await db.insert(spExcMarkets).values({ searchProfileId: p!.id, marketId: fintech!.id });
    const input = (await loadScoringInput(db, p!.id, now))!;
    expect(input.ctx.excludedMarketIds).toEqual(new Set([fintech!.id]));
    const payco = input.jobs.find((j) => j.companyId === ids.PayCo);
    expect(payco?.marketIds).toEqual([fintech!.id]);
    expect(input.jobs.find((j) => j.companyId === ids.Quiet)?.marketIds).toEqual([]);
  });
});
