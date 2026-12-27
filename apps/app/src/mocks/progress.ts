import type { ProgressEvent } from "@callback/shared";
import { sse } from "msw/sse";
import { API_URL } from "../api/client";

type Client = { send: (payload: { data: ProgressEvent }) => void };
const clients = new Map<number, Set<Client>>();

// Open EventSources per application, so other handlers can push steps to them.
// Browser only: MSW's sse() needs EventSource, which Node (Jest) doesn't have.
export const progressHandler = () =>
  sse<{ message: ProgressEvent }>(
    `${API_URL}/applications/:id/events`,
    ({ client, params }) => {
      const id = Number(params.id);
      const set = clients.get(id) ?? new Set<Client>();
      set.add(client);
      clients.set(id, set);
    },
  );

export function pushStep(
  applicationId: number,
  step: ProgressEvent["step"],
  message: string,
) {
  const event: ProgressEvent = { step, message, at: new Date().toISOString() };
  clients.get(applicationId)?.forEach((client) => client.send({ data: event }));
}

export function resetProgress() {
  clients.clear();
}
