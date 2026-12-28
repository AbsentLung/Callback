import { endedEventSchema, progressEventSchema, type ProgressEvent } from '@callback/shared';
import type { z } from 'zod';
import { API_URL } from './client';

type Handlers = { onProgress: (event: ProgressEvent) => void; onEnded: () => void };

function parse<T extends z.ZodType>(schema: T, message: Event): z.infer<T> | undefined {
  try {
    const result = schema.safeParse(JSON.parse((message as MessageEvent<string>).data));
    return result.success ? result.data : undefined;
  } catch {
    return undefined;
  }
}

// Live Apply progress over SSE. Core sends named events (progress, ended), which onmessage never sees.
// Web only for now: React Native has no built-in EventSource.
export function subscribeToProgress(applicationId: number, { onProgress, onEnded }: Handlers): () => void {
  if (typeof EventSource === 'undefined') return () => {};
  const source = new EventSource(`${API_URL}/applications/${applicationId}/events`);
  source.addEventListener('progress', (message) => {
    const event = parse(progressEventSchema, message);
    if (event) onProgress(event);
  });
  // Core closes the stream after ended; closing here too stops the browser reconnecting.
  source.addEventListener('ended', (message) => {
    if (!parse(endedEventSchema, message)) return;
    source.close();
    onEnded();
  });
  return () => source.close();
}
