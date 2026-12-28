import { and, desc, eq, isNull } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import { companies, companyMarkets, companySizes, jobs, markets } from '../../db/schema/index.js';
import type { LlmProvider } from '../../llm/llm.js';
import type { Log } from '../run/log.js';
import { readCompanyDetails } from './readDetails.js';

// About one fetch run's worth of a slow local model; the rest wait for the next run.
const maxCompaniesPerRun = 40;
// A stuck or down model shouldn't hold the run up call after call.
const maxFailuresInARow = 3;

export type FillDetailsResult = { checked: number; failed: number; stoppedEarly: boolean };

// Unchecked companies with an open job, and that job's posting (its newest).
async function companiesToCheck(db: Db) {
  const rows = await db
    .selectDistinctOn([companies.id], { companyId: companies.id, title: jobs.title, summary: jobs.summary })
    .from(companies)
    .innerJoin(jobs, and(eq(jobs.companyId, companies.id), isNull(jobs.closedAt)))
    .where(isNull(companies.detailsCheckedAt))
    .orderBy(companies.id, desc(jobs.firstSeen))
    .limit(maxCompaniesPerRun);
  return rows.map((r) => ({ companyId: r.companyId, posting: `${r.title}\n${r.summary ?? ''}` }));
}

// Q19 and the markets dealbreaker: what the posting says, or nothing. A company whose model
// call fails stays unchecked and is tried again next run.
export async function fillCompanyDetails(db: Db, llm: LlmProvider, log: Log, now: Date): Promise<FillDetailsResult> {
  const [marketRows, sizeRows, todo] = await Promise.all([
    db.select().from(markets), db.select().from(companySizes), companiesToCheck(db),
  ]);
  const lists = { markets: marketRows.map((m) => m.name), sizes: sizeRows };
  const result: FillDetailsResult = { checked: 0, failed: 0, stoppedEarly: false };
  let failedInARow = 0;
  for (const { companyId, posting } of todo) {
    if (failedInARow >= maxFailuresInARow) {
      result.stoppedEarly = true;
      break;
    }
    let details;
    try {
      details = await readCompanyDetails(llm, posting, lists);
      failedInARow = 0;
    } catch (err) {
      result.failed++;
      failedInARow++;
      log('companyDetails.llmFailed', { companyId, error: String(err) });
      continue;
    }
    // An unusable reply counts as checked with nothing found, like an unreadable HN comment.
    const marketIds = marketRows.filter((m) => details?.markets.includes(m.name)).map((m) => m.id);
    const sizeId = sizeRows.find((s) => s.label === details?.size)?.id;
    await db.transaction(async (tx) => {
      if (marketIds.length) {
        await tx.insert(companyMarkets).values(marketIds.map((marketId) => ({ companyId, marketId }))).onConflictDoNothing();
      }
      // A size already set (by hand or earlier) isn't overwritten.
      await tx.update(companies).set({ detailsCheckedAt: now }).where(eq(companies.id, companyId));
      if (sizeId !== undefined) {
        await tx.update(companies).set({ companySizeId: sizeId }).where(and(eq(companies.id, companyId), isNull(companies.companySizeId)));
      }
    });
    result.checked++;
  }
  log('companyDetails.finished', { ...result, waiting: todo.length - result.checked - result.failed });
  return result;
}
