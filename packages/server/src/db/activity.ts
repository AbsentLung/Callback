import type { Db } from './client.js';
import { userActivity } from './schema/index.js';

type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];
export type ActivityEvent = Omit<typeof userActivity.$inferInsert, 'id' | 'at'>;

// Every writer (Core, Fetch) goes through this. Activity is a record, not the work itself, so a
// failed write is reported to onError and never thrown into an apply or a fetch.
export async function recordActivity(
  db: Db | Tx, events: ActivityEvent | ActivityEvent[], onError: (err: unknown) => void,
): Promise<void> {
  const rows = Array.isArray(events) ? events : [events];
  if (rows.length === 0) return;
  try {
    await db.insert(userActivity).values(rows);
  } catch (err) {
    onError(err);
  }
}
