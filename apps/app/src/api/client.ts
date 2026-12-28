import { z } from 'zod';

// Core listens on localhost only in v1 (CORE_PORT default 4000).
export const API_URL = 'http://127.0.0.1:4000/api/v1';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

// Core's error handler replies { error } (plus issues on a 400).
const errorBodySchema = z.object({ error: z.string() });

export async function api<T extends z.ZodType>(
  path: string,
  schema: T,
  init?: RequestInit,
): Promise<z.infer<T>> {
  // JSON bodies only: fetch sets the multipart boundary itself, and Fastify rejects JSON with no body.
  const headers = typeof init?.body === 'string' ? { 'content-type': 'application/json', ...init.headers } : init?.headers;
  const res = await fetch(API_URL + path, { ...init, headers });
  const body = await readJson(res);
  if (!res.ok) {
    const parsed = errorBodySchema.safeParse(body);
    throw new ApiError(res.status, parsed.success ? parsed.data.error : `Request failed (${res.status})`);
  }
  const parsed = schema.safeParse(body);
  // A reply that doesn't match the contract gets one readable line, not a Zod dump.
  if (!parsed.success) throw new ApiError(res.status, unexpectedReply(init?.method ?? 'GET', path, parsed.error));
  return parsed.data;
}

function unexpectedReply(method: string, path: string, error: z.ZodError): string {
  const fields = [...new Set(error.issues.map((i) => i.path.join('.') || '(body)'))].slice(0, 3).join(', ');
  return `Unexpected reply from ${method} ${path.split('?')[0]} (${fields})`;
}

// 202/204 replies (e.g. Refresh) may have no body at all.
async function readJson(res: Response): Promise<unknown> {
  const text = await res.text();
  if (!text) return undefined;
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}
