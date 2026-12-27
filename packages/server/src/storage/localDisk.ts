import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { assertValidKey, BlobNotFoundError, type BlobStorage } from './blobStorage.js';

const isNotFound = (err: unknown) => (err as NodeJS.ErrnoException).code === 'ENOENT';

export function createLocalDiskStorage(rootDir: string): BlobStorage {
  const pathFor = (key: string) => {
    assertValidKey(key);
    return path.join(rootDir, ...key.split('/'));
  };

  return {
    async put(key, bytes) {
      const file = pathFor(key);
      await mkdir(path.dirname(file), { recursive: true });
      // Write then rename, so a reader never sees half a file.
      const tmp = `${file}.${randomUUID()}.tmp`;
      await writeFile(tmp, bytes);
      await rename(tmp, file);
    },
    async get(key) {
      try {
        return new Uint8Array(await readFile(pathFor(key)));
      } catch (err) {
        if (isNotFound(err)) throw new BlobNotFoundError(key);
        throw err;
      }
    },
    async delete(key) {
      await rm(pathFor(key), { force: true });
    },
  };
}
