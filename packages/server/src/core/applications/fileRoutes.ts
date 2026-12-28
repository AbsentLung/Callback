import { randomUUID } from 'node:crypto';
import { idParamsSchema } from '@callback/shared';
import { and, eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import type { Db } from '../../db/client.js';
import { applications, matches, searchProfiles } from '../../db/schema/index.js';
import { BlobNotFoundError, type BlobStorage } from '../../storage/blobStorage.js';
import { attachmentHeader, contentTypes, kindOfKey, readDocumentUpload } from '../documentUpload.js';
import { HttpError, notFound } from '../errors.js';

type Deps = { db: Db; storage: BlobStorage };

async function ownFiles(db: Db, userId: number, id: number) {
  const [row] = await db
    .select({
      appliedAt: applications.appliedAt, resumeKey: applications.resumeKey, resumeName: applications.resumeName,
      coverLetterKey: applications.coverLetterKey,
    })
    .from(applications)
    .innerJoin(matches, eq(matches.id, applications.matchId))
    .innerJoin(searchProfiles, eq(searchProfiles.id, matches.searchProfileId))
    .where(and(eq(applications.id, id), eq(searchProfiles.userId, userId)));
  if (!row) throw notFound('Application');
  return row;
}

// Retry copies coverLetterKey, so another attempt may still point at the old file.
async function deleteIfUnused(db: Db, storage: BlobStorage, key: string): Promise<void> {
  const [used] = await db
    .select({ id: applications.id })
    .from(applications)
    .where(eq(applications.coverLetterKey, key))
    .limit(1);
  if (!used) await storage.delete(key);
}

export async function fileRoutes(api: FastifyInstance, { db, storage }: Deps): Promise<void> {
  api.get('/applications/:id/resume', async (req, reply) => {
    const { id } = idParamsSchema.parse(req.params);
    const { resumeKey, resumeName } = await ownFiles(db, req.userId, id);
    const kind = kindOfKey(resumeKey);
    let bytes: Uint8Array;
    try {
      bytes = await storage.get(resumeKey);
    } catch (err) {
      if (err instanceof BlobNotFoundError) throw notFound('Resume file');
      throw err;
    }
    return reply
      .header('content-type', contentTypes[kind])
      .header('content-disposition', attachmentHeader(resumeName ?? `resume.${kind}`))
      .send(Buffer.from(bytes));
  });

  api.put('/applications/:id/cover-letter', async (req, reply) => {
    const { id } = idParamsSchema.parse(req.params);
    const attempt = await ownFiles(db, req.userId, id);
    if (attempt.appliedAt) throw new HttpError(409, 'This application was already submitted');
    const { bytes, kind, filename } = await readDocumentUpload(req, 'cover-letter');
    // A fresh key per upload, so replacing never overwrites a file another attempt sent.
    const key = `cover-letters/${req.userId}/${randomUUID()}.${kind}`;
    await storage.put(key, bytes);
    await db.update(applications).set({ coverLetterKey: key, coverLetterName: filename }).where(eq(applications.id, id));
    if (attempt.coverLetterKey) await deleteIfUnused(db, storage, attempt.coverLetterKey);
    return reply.status(204).send();
  });
}
