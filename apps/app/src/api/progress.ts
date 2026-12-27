import { progressEventSchema, type ProgressEvent } from '@callback/shared';
import { API_URL } from './client';

// Live Apply progress over SSE. Web only for now: React Native has no built-in EventSource.
export function subscribeToProgress(applicationId: number, onEvent: (event: ProgressEvent) => void): () => void {
  if (typeof EventSource === 'undefined') return () => {};
  const source = new EventSource(`${API_URL}/applications/${applicationId}/events`);
  source.onmessage = (message: MessageEvent<string>) => {
    let data: unknown;
    try {
      data = JSON.parse(message.data);
    } catch {
      return;
    }
    const event = progressEventSchema.safeParse(data);
    if (event.success) onEvent(event.data);
  };
  return () => source.close();
}
