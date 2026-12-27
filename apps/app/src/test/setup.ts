import { waitFor } from '@testing-library/react-native';
import { resetDb } from '../mocks/db';
import { resetProgress } from '../mocks/progress';
import { server } from '../mocks/server';

declare global {
  var __nodeFetch: Pick<typeof globalThis, 'fetch' | 'Request' | 'Response' | 'Headers'>;
}

// Expo reinstalls its native fetch when test files import Expo modules; restore Node's before MSW patches it.
function useNodeFetch() {
  for (const [name, value] of Object.entries(globalThis.__nodeFetch)) {
    Object.defineProperty(globalThis, name, { value, writable: true, configurable: true });
  }
}

// A refetch still in flight when a test ends would land in the next test's render.
let inFlight = 0;
server.events.on('request:start', () => inFlight++);
server.events.on('request:end', () => inFlight--);

beforeAll(() => {
  useNodeFetch();
  server.listen({ onUnhandledFrame: 'error' });
});
afterEach(async () => {
  await waitFor(() => expect(inFlight).toBe(0));
  server.resetHandlers();
  resetDb();
  resetProgress();
});
afterAll(() => server.close());
