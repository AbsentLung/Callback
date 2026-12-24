// Resumes and cover letters; local disk in v1, R2 then S3 later.
export interface BlobStorage {
  put(key: string, bytes: Uint8Array): Promise<void>;
  get(key: string): Promise<Uint8Array>;
  delete(key: string): Promise<void>;
}

export class BlobNotFoundError extends Error {
  constructor(key: string) {
    super(`Blob not found: ${key}`);
  }
}

// Segments must start with a letter or digit, which rules out "..", "." and absolute paths.
const keyPattern = /^[A-Za-z0-9][A-Za-z0-9._-]*(\/[A-Za-z0-9][A-Za-z0-9._-]*)*$/;

export function assertValidKey(key: string): void {
  if (key.length > 512 || !keyPattern.test(key)) throw new Error(`Invalid blob key: ${key}`);
}
