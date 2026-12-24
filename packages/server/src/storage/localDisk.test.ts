import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { BlobNotFoundError, type BlobStorage } from './blobStorage.js';
import { createLocalDiskStorage } from './localDisk.js';

describe('local disk storage', () => {
  let dir: string;
  let storage: BlobStorage;

  beforeEach(async () => {
    dir = await mkdtemp(path.join(tmpdir(), 'callback-blobs-'));
    storage = createLocalDiskStorage(dir);
  });
  afterEach(() => rm(dir, { recursive: true, force: true }));

  it('round-trips bytes under nested keys', async () => {
    const bytes = new TextEncoder().encode('%PDF-1.7 resume');
    await storage.put('users/1/resume.pdf', bytes);
    expect(await storage.get('users/1/resume.pdf')).toEqual(bytes);
  });

  it('overwrites, deletes, and reports missing blobs', async () => {
    await storage.put('a.txt', new Uint8Array([1]));
    await storage.put('a.txt', new Uint8Array([2]));
    expect(await storage.get('a.txt')).toEqual(new Uint8Array([2]));
    await storage.delete('a.txt');
    await expect(storage.get('a.txt')).rejects.toBeInstanceOf(BlobNotFoundError);
    await expect(storage.delete('a.txt')).resolves.toBeUndefined();
  });

  it('rejects keys that could escape the root', async () => {
    for (const key of ['../x', 'a/../../x', '/etc/passwd', 'a//b', '.hidden', '']) {
      await expect(storage.put(key, new Uint8Array())).rejects.toThrow(/Invalid blob key/);
    }
  });
});
