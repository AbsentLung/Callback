import { type AnyColumn, type SQL, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { jobs, sources, userWatchCompanies } from '../../db/schema/index.js';

// Board jobs reach everyone; career-page jobs only users watching that company.
function availableTo(sourceId: AnyColumn, companyId: AnyColumn, userId: AnyColumn | number): SQL {
  const s = alias(sources, 'avail_source');
  const w = alias(userWatchCompanies, 'avail_watch');
  return sql`(exists (select 1 from ${sources} ${s} where ${s.id} = ${sourceId} and ${s.kind} = 'board')
    or exists (select 1 from ${userWatchCompanies} ${w} where ${w.companyId} = ${companyId} and ${w.userId} = ${userId}))`;
}

// Open jobs this user should see: their own primaries, plus a board copy standing in for a
// primary they can't see (a career-page job at a company they don't, or no longer, watch).
// Of several such copies, only the first seen shows.
export function visibleTo(userId: AnyColumn | number): SQL {
  const primary = alias(jobs, 'vis_primary');
  const sibling = alias(jobs, 'vis_sibling');
  return sql`(${jobs.closedAt} is null
    and ${availableTo(jobs.sourceId, jobs.companyId, userId)}
    and (${jobs.duplicateOf} is null or (
      not exists (select 1 from ${jobs} ${primary} where ${primary.id} = ${jobs.duplicateOf}
        and ${primary.closedAt} is null and ${availableTo(primary.sourceId, primary.companyId, userId)})
      and not exists (select 1 from ${jobs} ${sibling} where ${sibling.duplicateOf} = ${jobs.duplicateOf}
        and ${sibling.id} <> ${jobs.id} and ${sibling.closedAt} is null
        and ${availableTo(sibling.sourceId, sibling.companyId, userId)}
        and (${sibling.firstSeen}, ${sibling.id}) < (${jobs.firstSeen}, ${jobs.id})))))`;
}
