import type { ResumeParseResult } from '@callback/shared';
import type { FastifyInstance } from 'fastify';
import type { Db } from '../../db/client.js';
import { locations } from '../../db/schema/index.js';
import { createLocationResolver } from '../../fetch/normalize/locations.js';
import { HttpError } from '../errors.js';
import { locationView } from '../jobs/picklistRoutes.js';
import { importLinkedIn, maxExportBytes, readExport, type ResolvePlace } from './linkedinImport.js';

// Fetch's resolver, so "Brooklyn, New York, United States" lands on the same tree node a job would.
async function placeResolver(db: Db): Promise<ResolvePlace> {
  const rows = await db.select().from(locations);
  const resolve = createLocationResolver(rows);
  return async (raw) => {
    const { locationId } = resolve(raw);
    return locationId === null ? null : locationView(db, locationId);
  };
}

export async function linkedinRoutes(api: FastifyInstance, { db }: { db: Db }): Promise<void> {
  // The ZIP is read in memory and never stored: the full export also holds messages and connections.
  api.post('/me/linkedin-import', async (req): Promise<ResumeParseResult> => {
    if (!req.isMultipart()) throw new HttpError(415, 'Send the ZIP as multipart/form-data');
    const file = await req.file({ limits: { fileSize: maxExportBytes, files: 1 } });
    if (!file) throw new HttpError(400, 'No file uploaded');
    const files = await readExport(new Uint8Array(await file.toBuffer()));
    return importLinkedIn(files, await placeResolver(db));
  });
}
