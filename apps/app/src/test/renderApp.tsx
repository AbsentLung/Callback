import { renderRouter, type MockContextConfig } from 'expo-router/testing-library';

// renderRouter switches on fake timers; jest config leaves Node's tick queues real so MSW still responds.
export function renderApp(routes: MockContextConfig, initialUrl: string) {
  return renderRouter(routes, { initialUrl });
}
