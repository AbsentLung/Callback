import { and, eq, isNull, not } from 'drizzle-orm';
import type { FastifyBaseLogger } from 'fastify';
import type { Db } from '../../db/client.js';
import { applications } from '../../db/schema/index.js';
import type { JobQueue } from '../../queue/jobQueue.js';
import { type AttemptEvents, endedBecause, endedBy } from './attemptEvents.js';
import { endedFields, unclearBecause } from './unclear.js';

export const stalledError = 'Apply stopped before it finished';

// Mode A waiting for review has no job by design: approve sends the next one.
const reviewing = and(eq(applications.mode, 'A'), eq(applications.step, 'waitingForYou'))!;
const running = and(isNull(applications.endedAt), not(reviewing));

// Ends running attempts whose apply job is gone (Apply crashed), so they don't block the company forever.
// An attempt is inserted just before its job is sent, so after the first sweep one is ended only when two
// sweeps in a row find no job for it.
export class StalledSweep {
  private missed: Set<number> | null = null;

  constructor(
    private readonly db: Db, private readonly queue: JobQueue, private readonly events: AttemptEvents,
    private readonly log: FastifyBaseLogger,
  ) {}

  async sweep(): Promise<number[]> {
    const rows = await this.db.select({ id: applications.id }).from(applications).where(running);
    const jobless: number[] = [];
    for (const { id } of rows) {
      if (!await this.queue.hasOpenJob('apply', { applicationId: id })) jobless.push(id);
    }
    // At startup no apply is between insert and send in this process, so nothing needs a second look.
    const due = this.missed ? jobless.filter((id) => this.missed!.has(id)) : jobless;
    this.missed = new Set(jobless.filter((id) => !due.includes(id)));
    const ended: number[] = [];
    for (const id of due) if (await this.end(id)) ended.push(id);
    return ended;
  }

  private async end(id: number): Promise<boolean> {
    const now = new Date();
    const [row] = await this.db
      .update(applications)
      .set({ endedAt: now, ...endedFields(unclearBecause.stopped, stalledError) })
      .where(and(eq(applications.id, id), running))
      .returning({ handoff: applications.handoff });
    if (!row) return false;
    this.log.warn({ applicationId: id, handoff: row.handoff }, 'Ended an attempt whose apply job is gone');
    await this.events.ended(id, endedBy(row.handoff, endedBecause.failed(stalledError), unclearBecause.stopped), now);
    return true;
  }

  // Runs now, then every `everyMs`; a failed sweep is logged and the next one tries again.
  start(everyMs: number): () => void {
    let busy = false;
    const run = async () => {
      if (busy) return;
      busy = true;
      try {
        await this.sweep();
      } catch (err) {
        this.log.error({ err }, 'Sweep for stalled applications failed');
      } finally {
        busy = false;
      }
    };
    void run();
    const timer = setInterval(run, everyMs);
    timer.unref();
    return () => clearInterval(timer);
  }
}

export const sweepEveryMs = 5 * 60 * 1000;
