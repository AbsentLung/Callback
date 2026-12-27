import { QueryClientProvider } from '@tanstack/react-query';
import { Slot } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { createQueryClient } from '../api/queryClient';
import { TopBar } from '../components/TopBar';
import { startMocks, usesBrowserMocks } from '../mocks/start';

export default function RootLayout() {
  const [queryClient] = useState(createQueryClient);
  const [ready, setReady] = useState(!usesBrowserMocks);

  useEffect(() => {
    if (usesBrowserMocks) startMocks().then(() => setReady(true));
  }, []);

  // Render nothing until MSW is listening, or the first fetches would miss it.
  if (!ready) return null;
  return (
    <QueryClientProvider client={queryClient}>
      <View style={styles.root}>
        <TopBar />
        <Slot />
      </View>
    </QueryClientProvider>
  );
}

const styles = StyleSheet.create({ root: { flex: 1, backgroundColor: '#fff' } });
