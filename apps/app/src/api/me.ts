import { meViewSchema, type PatchMe } from '@callback/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from './client';

export function useMe() {
  return useQuery({ queryKey: ['me'], queryFn: () => api('/me', meViewSchema) });
}

export function useUpdateMe() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (patch: PatchMe) => api('/me', meViewSchema, { method: 'PATCH', body: JSON.stringify(patch) }),
    onSuccess: (me) => queryClient.setQueryData(['me'], me),
  });
}
