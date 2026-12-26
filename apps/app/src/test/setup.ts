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

beforeAll(() => {
  useNodeFetch();
  server.listen({ onUnhandledFrame: 'error' });
});
afterEach(() => server.resetHandlers());
afterAll(() => server.close());
