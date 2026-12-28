import { and, eq, or, type SQL, sql } from 'drizzle-orm';
import { applications } from '../../db/schema/index.js';

// Submit may already have been clicked: Apply was submitting, or mode B had the form open for the user.
export const mayHaveSubmitted = or(
  eq(applications.step, 'submitting'),
  and(eq(applications.mode, 'B'), eq(applications.step, 'waitingForYou')),
)!;

export const unclearBecause = {
  cancelled: 'Cancelled after Submit may have been clicked, so it may have gone through',
  stopped: 'Apply stopped after Submit may have been clicked, so it may have gone through',
};

// Columns for ending a running attempt: unclear if it may have been submitted, otherwise `error` (if given).
export function endedFields(unclearReason: string, error?: string): { handoff: SQL; error: SQL } {
  return {
    handoff: sql`CASE WHEN ${mayHaveSubmitted} THEN 'unclear'::handoff ELSE ${applications.handoff} END`,
    error: sql`CASE WHEN ${mayHaveSubmitted} THEN ${unclearReason} ELSE ${error ?? null}::text END`,
  };
}

export const notWhileUnclear = 'This application may have been submitted. Say whether it went through first';
