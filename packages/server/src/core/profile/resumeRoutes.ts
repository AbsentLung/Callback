import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import type { Db } from '../../db/client.js';
import { applications, users } from '../../db/schema/index.js';
import type { LlmProvider } from '../../llm/llm.js';
import { BlobNotFoundError, type BlobStorage } from '../../storage/blobStorage.js';
import { contentTypes, kindOfKey, readDocumentUpload } from '../documentUpload.js';
import { notFound } from '../errors.js';
import { loadMe } from './meRoutes.js';
import { parseResume } from './resumeParse.js';

type Deps = { db: Db; storage: BlobStorage; llm: LlmProvider };

async function currentResumeKey(db: Db, userId: number): Promise<string | null> {
  const [row] = await db.select({ key: users.resumeKey }).from(users).where(eq(users.id, userId));
  return row?.key ?? null;
}

// An application keeps the resume it was sent with, so only delete blobs nothing points at.
async function deleteIfUnused(db: Db, storage: BlobStorage, key: string): Promise<void> {
  const [used] = await db
    .select({ id: applications.id })
    .from(applications)
    .where(eq(applications.resumeKey, key))
    .limit(1);
  if (!used) await storage.delete(key);
}

async function loadResume(db: Db, storage: BlobStorage, userId: number) {
  const key = await currentResumeKey(db, userId);
  if (!key) throw notFound('Resume');
  try {
    return { key, bytes: await storage.get(key) };
  } catch (err) {
    if (err instanceof BlobNotFoundError) throw notFound('Resume file');
    throw err;
  }
}

export async function resumeRoutes(api: FastifyInstance, deps: Deps): Promise<void> {
  const { db, storage, llm } = deps;

  api.put('/me/resume', async (req) => {
    const { bytes, kind } = await readDocumentUpload(req);
    const oldKey = await currentResumeKey(db, req.userId);
    // A fresh key per upload, so replacing never overwrites a file an application sent.
    const key = `resumes/${req.userId}/${randomUUID()}.${kind}`;
    await storage.put(key, bytes);
    await db.update(users).set({ resumeKey: key }).where(eq(users.id, req.userId));
    if (oldKey) await deleteIfUnused(db, storage, oldKey);
    return loadMe(db, req.userId);
  });

  api.get('/me/resume', async (req, reply) => {
    const { key, bytes } = await loadResume(db, storage, req.userId);
    const kind = kindOfKey(key);
    return reply
      .header('content-type', contentTypes[kind])
      .header('content-disposition', `attachment; filename="resume.${kind}"`)
      .send(Buffer.from(bytes));
  });

  // Proposals only: nothing is saved until the client confirms through the profile routes.
  api.post('/me/resume/parse', async (req) => {
    const { key, bytes } = await loadResume(db, storage, req.userId);
    return parseResume(llm, bytes, kindOfKey(key));
  });
}
