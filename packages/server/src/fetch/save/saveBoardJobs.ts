import { companyNameKey } from '@callback/shared';
import { and, eq, inArray, isNull, lt, or } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import { findOrCreateCompanies } from '../../db/companies.js';
import { jobs } from '../../db/schema/index.js';
import type { NormalizedJob } from '../normalize/normalize.js';
import { dedupeTitles } from './dedupe.js';
import { saveCompanyJobs, type SaveResult } from './saveJobs.js';

export type BoardJob = NormalizedJob & { companyName: string };

export type BoardSaveInput = {
  sourceId: number;
  jobs: BoardJob[];
  fetchedAt: Date;
  // True only when `jobs` is the board's whole current list; then every open job of this
  // source that isn't in it closes. Remotive: the full feed came back. Hacker News: the first
  // fetch of a new monthly thread, which closes the last thread's jobs.
  complete: boolean;
  // Also close open jobs posted before this (Hacker News: the current thread's start).
  closePostedBefore?: Date;
  // Jobs still listed though their posting was invalid this time: kept open.
  stillListed?: string[];
};

export type BoardSaveResult = SaveResult & { companies: number };

// Saves one board's jobs across all its companies, in one transaction.
export async function saveBoardJobs(db: Db, input: BoardSaveInput): Promise<BoardSaveResult> {
  return db.transaction(async (tx) => {
    const companyIds = await findOrCreateCompanies(tx, input.jobs.map((j) => j.companyName));
    const byCompany = new Map<number, NormalizedJob[]>();
    for (const j of input.jobs) {
      const companyId = companyIds.get(companyNameKey(j.companyName))!;
      byCompany.set(companyId, [...(byCompany.get(companyId) ?? []), j]);
    }
    const total = { inserted: 0, updated: 0, closed: 0, companies: byCompany.size };
    for (const [companyId, list] of byCompany) {
      // Closing is done once for the whole source below, not per company.
      const r = await saveCompanyJobs(tx, { companyId, sourceId: input.sourceId, jobs: list, fetchedAt: input.fetchedAt, complete: false });
      total.inserted += r.inserted;
      total.updated += r.updated;
    }
    if (input.stillListed?.length) {
      await tx.update(jobs).set({ lastSeen: input.fetchedAt })
        .where(and(eq(jobs.sourceId, input.sourceId), inArray(jobs.externalId, input.stillListed)));
    }
    const missing = input.complete && input.jobs.length > 0 ? lt(jobs.lastSeen, input.fetchedAt) : undefined;
    const old = input.closePostedBefore ? lt(jobs.postedAt, input.closePostedBefore) : undefined;
    if (!missing && !old) return total;
    const closed = await tx
      .update(jobs)
      .set({ closedAt: input.fetchedAt })
      .where(and(eq(jobs.sourceId, input.sourceId), isNull(jobs.closedAt), or(missing, old)))
      .returning({ companyId: jobs.companyId, titleKey: jobs.titleKey });
    const titlesByCompany = new Map<number, Set<string>>();
    for (const c of closed) titlesByCompany.set(c.companyId, (titlesByCompany.get(c.companyId) ?? new Set()).add(c.titleKey));
    // A closed board copy may have been some other job's primary, so regroup what's left.
    for (const [companyId, keys] of titlesByCompany) await dedupeTitles(tx, companyId, [...keys]);
    return { ...total, closed: closed.length };
  });
}
