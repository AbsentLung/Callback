import { meViewSchema } from '@callback/shared';
import { useQuery } from '@tanstack/react-query';
import { api } from './client';

export function useMe() {
  return useQuery({ queryKey: ['me'], queryFn: () => api('/me', meViewSchema) });
}
