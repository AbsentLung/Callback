import type { ApplicationEvent, ProgressEvent } from '@callback/shared';

type Listener = (event: ApplicationEvent) => void;

// In-process fan-out: Apply reports to Core, and Core relays to open SSE streams. One Core process in v1.
export class AttemptEvents {
  private readonly listeners = new Map<number, Set<Listener>>();

  subscribe(id: number, listener: Listener): () => void {
    const set = this.listeners.get(id) ?? new Set<Listener>();
    set.add(listener);
    this.listeners.set(id, set);
    return () => {
      set.delete(listener);
      if (set.size === 0) this.listeners.delete(id);
    };
  }

  progress(id: number, data: ProgressEvent): void {
    this.emit(id, { event: 'progress', data });
  }

  ended(id: number, at = new Date()): void {
    this.emit(id, { event: 'ended', data: { at: at.toISOString() } });
  }

  private emit(id: number, event: ApplicationEvent): void {
    for (const listener of [...(this.listeners.get(id) ?? [])]) listener(event);
  }
}
