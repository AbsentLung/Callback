import type { ApplicationEvent, Handoff, ProgressEvent } from '@callback/shared';
import { eq } from 'drizzle-orm';
import type { FastifyBaseLogger } from 'fastify';
import { recordActivity } from '../../db/activity.js';
import type { Db } from '../../db/client.js';
import { applications, matches, searchProfiles } from '../../db/schema/index.js';

type Listener = (event: ApplicationEvent) => void;
// Why an attempt ended, for the Activity screen.
export type EndedWhy = { message: string; handoff?: Handoff };

// Messages for each way an attempt can end, so every writer says it the same way.
export const endedBecause = {
  submitted: { message: 'Submitted the application' },
  dryRun: { message: 'Dry run: stopped before the final Submit' },
  cancelled: { message: 'Cancelled' },
  dismissed: { message: 'Dismissed while it was running, so it was cancelled' },
  notQueued: { message: 'Could not queue the application' },
  failed: (error: string): EndedWhy => ({ message: `Failed: ${error}` }),
  unclear: (reason: string): EndedWhy => ({ handoff: 'unclear', message: `Not sure it went through: ${reason}` }),
  handoff: (handoff: Handoff): EndedWhy => ({
    handoff,
    message: {
      login: 'Stopped: the site asks you to sign in or prove you are human',
      newQuestions: 'Stopped: the form has questions that need your answers',
      unsupported: 'Stopped: this application form is not supported yet',
      unclear: 'Stopped: not sure whether the application went through',
    }[handoff],
  }),
} as const;

// Ending a running attempt can turn it unclear (it may have been submitted); then that is the reason to record.
export function endedBy(handoff: Handoff | null, why: EndedWhy, unclearReason: string): EndedWhy {
  return handoff === 'unclear' ? endedBecause.unclear(unclearReason) : why;
}

// In-process fan-out to open SSE streams (one Core process in v1), plus the Activity record of each
// step and ending. The record never throws: recordActivity reports a failed write to the log.
export class AttemptEvents {
  private readonly listeners = new Map<number, Set<Listener>>();

  constructor(private readonly db: Db, private readonly log: FastifyBaseLogger) {}

  subscribe(id: number, listener: Listener): () => void {
    const set = this.listeners.get(id) ?? new Set<Listener>();
    set.add(listener);
    this.listeners.set(id, set);
    return () => {
      set.delete(listener);
      if (set.size === 0) this.listeners.delete(id);
    };
  }

  async progress(id: number, data: ProgressEvent): Promise<void> {
    this.emit(id, { event: 'progress', data });
    await this.record(id, { kind: 'applyStep', step: data.step, message: data.message });
  }

  async ended(id: number, why: EndedWhy, at = new Date()): Promise<void> {
    this.emit(id, { event: 'ended', data: { at: at.toISOString() } });
    await this.record(id, { kind: 'applyEnded', message: why.message, handoff: why.handoff ?? null });
  }

  private emit(id: number, event: ApplicationEvent): void {
    for (const listener of [...(this.listeners.get(id) ?? [])]) listener(event);
  }

  private async record(
    applicationId: number, row: { kind: 'applyStep' | 'applyEnded'; message: string; step?: ProgressEvent['step']; handoff?: Handoff | null },
  ): Promise<void> {
    const onError = (err: unknown) => this.log.warn({ err, applicationId }, 'Could not record activity');
    try {
      const [owner] = await this.db
        .select({ userId: searchProfiles.userId })
        .from(applications)
        .innerJoin(matches, eq(matches.id, applications.matchId))
        .innerJoin(searchProfiles, eq(searchProfiles.id, matches.searchProfileId))
        .where(eq(applications.id, applicationId));
      if (owner) await recordActivity(this.db, { ...row, userId: owner.userId, applicationId }, onError);
    } catch (err) {
      onError(err);
    }
  }
}
