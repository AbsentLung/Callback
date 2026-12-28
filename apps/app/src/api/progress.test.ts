import { subscribeToProgress } from './progress';

// Just enough of EventSource for named events.
class FakeEventSource {
  static last: FakeEventSource | undefined;
  listeners = new Map<string, ((message: { data: string }) => void)[]>();
  closed = false;
  onmessage: (() => void) | null = null;
  constructor(readonly url: string) {
    FakeEventSource.last = this;
  }
  addEventListener(name: string, listener: (message: { data: string }) => void) {
    this.listeners.set(name, [...(this.listeners.get(name) ?? []), listener]);
  }
  emit(name: string, data: unknown) {
    this.listeners.get(name)?.forEach((l) => l({ data: typeof data === 'string' ? data : JSON.stringify(data) }));
  }
  close() {
    this.closed = true;
  }
}

beforeEach(() => {
  Object.assign(globalThis, { EventSource: FakeEventSource });
});
afterEach(() => {
  Reflect.deleteProperty(globalThis, 'EventSource');
});

it('passes valid named progress events on and ignores the rest', () => {
  const steps: string[] = [];
  const unsubscribe = subscribeToProgress(5, { onProgress: (e) => steps.push(e.step), onEnded: () => {} });
  const source = FakeEventSource.last!;
  expect(source.url).toBe('http://127.0.0.1:4000/api/v1/applications/5/events');
  source.emit('progress', { step: 'drafting', message: 'Drafting', at: '2026-12-27T10:00:00Z' });
  source.emit('progress', { step: 'filled', message: 'old step', at: '2026-12-27T10:00:00Z' });
  source.emit('progress', 'not json');
  // Core never sends unnamed messages; nothing listens for them.
  expect(source.onmessage).toBeNull();
  expect(steps).toEqual(['drafting']);
  unsubscribe();
  expect(source.closed).toBe(true);
});

it('closes the stream on ended, so the browser stops reconnecting', () => {
  const onEnded = jest.fn();
  subscribeToProgress(5, { onProgress: () => {}, onEnded });
  const source = FakeEventSource.last!;
  source.emit('ended', { at: '2026-12-27T10:05:00Z' });
  expect(source.closed).toBe(true);
  expect(onEnded).toHaveBeenCalledTimes(1);
});
