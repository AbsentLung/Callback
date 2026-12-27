import { subscribeToProgress } from './progress';

class FakeEventSource {
  static last: FakeEventSource | undefined;
  onmessage: ((message: { data: string }) => void) | null = null;
  closed = false;
  constructor(readonly url: string) {
    FakeEventSource.last = this;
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

it('passes valid progress events on, ignores the rest, and closes on unsubscribe', () => {
  const steps: string[] = [];
  const unsubscribe = subscribeToProgress(5, (event) => steps.push(event.step));
  const source = FakeEventSource.last;
  expect(source?.url).toBe('http://127.0.0.1:4000/api/v1/applications/5/events');

  source?.onmessage?.({ data: JSON.stringify({ step: 'drafting', message: 'Drafting', at: '2026-12-27T10:00:00Z' }) });
  source?.onmessage?.({ data: JSON.stringify({ step: 'filled', message: 'old step', at: '2026-12-27T10:00:00Z' }) });
  source?.onmessage?.({ data: 'not json' });
  expect(steps).toEqual(['drafting']);

  unsubscribe();
  expect(source?.closed).toBe(true);
});
