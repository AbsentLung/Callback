import { Platform } from 'react-native';

// Core has no app routes yet, so the web dev build always runs against MSW.
export async function startMocks(): Promise<void> {
  if (!__DEV__ || Platform.OS !== 'web') return;
  const { worker } = await import('./browser');
  // Bypass so Metro's own bundle and asset requests pass through untouched.
  await worker.start({ onUnhandledFrame: 'bypass' });
}
