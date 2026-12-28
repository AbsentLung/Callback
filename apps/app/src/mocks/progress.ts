import type { EndedEvent, ProgressEvent } from '@callback/shared';
import { sse } from 'msw/sse';
import { API_URL } from '../api/client';

type Events = { progress: ProgressEvent; ended: EndedEvent };
type Client = {
  send: (payload: { event: 'progress'; data: ProgressEvent } | { event: 'ended'; data: EndedEvent }) => void;
  close: () => void;
};
const clients = new Map<number, Set<Client>>();
const latest = new Map<number, ProgressEvent>();

// Like Core: named progress and ended events, the latest step replayed on connect, and the stream closed after ended.
// Browser only: MSW's sse() needs EventSource, which Node (Jest) doesn't have.
export const progressHandler = () =>
  sse<Events>(`${API_URL}/applications/:id/events`, ({ client, params }) => {
    const id = Number(params.id);
    const set = clients.get(id) ?? new Set<Client>();
    set.add(client);
    clients.set(id, set);
    const last = latest.get(id);
    if (last) client.send({ event: 'progress', data: last });
  });

export function pushStep(applicationId: number, step: ProgressEvent['step'], message: string) {
  const event: ProgressEvent = { step, message, at: new Date().toISOString() };
  latest.set(applicationId, event);
  clients.get(applicationId)?.forEach((client) => client.send({ event: 'progress', data: event }));
}

export function pushEnded(applicationId: number) {
  const event: EndedEvent = { at: new Date().toISOString() };
  clients.get(applicationId)?.forEach((client) => {
    client.send({ event: 'ended', data: event });
    client.close();
  });
  clients.delete(applicationId);
}

export function resetProgress() {
  clients.clear();
  latest.clear();
}
