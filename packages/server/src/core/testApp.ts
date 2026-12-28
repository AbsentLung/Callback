import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { createDb, type Db } from '../db/client.js';
import { seed } from '../db/seed/seed.js';
import { assertTestDbName, testDatabaseUrl } from '../db/testDb.js';
import type { LlmProvider } from '../llm/llm.js';
import type { JobQueue, QueueName, QueuePayload } from '../queue/jobQueue.js';
import type { BlobStorage } from '../storage/blobStorage.js';
import { createLocalDiskStorage } from '../storage/localDisk.js';
import { buildApp } from './app.js';
import { findSeededUserId } from './authStub.js';

export type TestApp = {
  app: FastifyInstance;
  db: Db;
  storage: BlobStorage;
  queue: RecordingQueue;
  userId: number;
  close: () => Promise<void>;
};

// Wipe every table and reseed, so each test starts from the same picklists and one user.
export async function resetDb(db: Db): Promise<number> {
  const { rows: [current] } = await db.execute<{ name: string }>(sql`SELECT current_database() AS name`);
  assertTestDbName(current!.name);
  const { rows } = await db.execute<{ tablename: string }>(
    sql`SELECT tablename FROM pg_tables WHERE schemaname = 'public'`,
  );
  const tables = rows.map((r) => `"public"."${r.tablename}"`).join(', ');
  await db.execute(sql.raw(`TRUNCATE ${tables} RESTART IDENTITY CASCADE`));
  await seed(db);
  return findSeededUserId(db);
}

// Tests never reach a real model; ones that need replies pass their own fake.
export const noLlm: LlmProvider = {
  generate: async () => {
    throw new Error('No LLM in this test');
  },
};

// Stands in for pg-boss: records what Core sent so tests can assert on it.
type Recorded = { name: QueueName; data: unknown };
// open: application ids hasOpenJob reports a live apply job for.
export type RecordingQueue = JobQueue & { sent: Recorded[]; cancelled: Recorded[]; open: Set<number> };

export function recordingQueue(): RecordingQueue {
  const sent: Recorded[] = [];
  const cancelled: Recorded[] = [];
  const open = new Set<number>();
  return {
    sent,
    cancelled,
    open,
    async send<N extends QueueName>(name: N, data: QueuePayload<N>) {
      sent.push({ name, data });
    },
    async work() {},
    async cancel<N extends QueueName>(name: N, match: Partial<QueuePayload<N>>) {
      cancelled.push({ name, data: match });
      return 0;
    },
    async hasOpenJob<N extends QueueName>(_name: N, match: Partial<QueuePayload<N>>) {
      return 'applicationId' in match && open.has(match.applicationId as number);
    },
    async stop() {},
  };
}

export const testServiceToken = 'test-service-token-that-is-long-enough-123';

export async function createTestApp(opts: { llm?: LlmProvider } = {}): Promise<TestApp> {
  const { db, pool } = createDb(testDatabaseUrl);
  const userId = await resetDb(db);
  // Real local-disk storage in a throwaway folder, so uploads are exercised end to end.
  const blobDir = await mkdtemp(path.join(tmpdir(), 'callback-blobs-'));
  const storage = createLocalDiskStorage(blobDir);
  const queue = recordingQueue();
  const app = buildApp({
    db, storage, llm: opts.llm ?? noLlm, queue, userId, serviceToken: testServiceToken,
  });
  return {
    app,
    db,
    storage,
    queue,
    userId,
    close: async () => {
      await app.close();
      await pool.end();
      await rm(blobDir, { recursive: true, force: true });
    },
  };
}
