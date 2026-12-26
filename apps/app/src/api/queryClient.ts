import { QueryClient } from '@tanstack/react-query';

export function createQueryClient(): QueryClient {
  const isTest = process.env.NODE_ENV === 'test';
  return new QueryClient({
    defaultOptions: {
      // In tests: no retry delays, and no 5-minute GC timer keeping Jest alive after the run.
      queries: isTest ? { retry: false, gcTime: Infinity } : {},
    },
  });
}
