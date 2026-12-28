import { Platform } from 'react-native';

// Web dev runs against MSW unless EXPO_PUBLIC_API_MOCKS=off (npm run dev:real), which talks to real Core.
export const usesBrowserMocks = __DEV__ && Platform.OS === 'web' && process.env.EXPO_PUBLIC_API_MOCKS !== 'off';

export async function startMocks(): Promise<void> {
  if (!usesBrowserMocks) return;
  const { worker } = await import('./browser');
  // Bypass so Metro's own bundle and asset requests pass through untouched.
  await worker.start({ onUnhandledFrame: 'bypass' });
}
