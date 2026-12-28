import {
  applicationDetailSchema,
  applicationDraftSchema,
  applicationListItemSchema,
  applicationsPageSchema,
  type ApplicationTab,
  type approveApplicationSchema,
  type PatchApplicationDraft,
} from '@callback/shared';
import { keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { api } from './client';

export function useApplications(tab: ApplicationTab) {
  return useQuery({
    queryKey: ['applications', tab],
    queryFn: () => api(`/applications?tab=${tab}`, applicationsPageSchema),
  });
}

export const applicationsPageSize = 25;

export function useApplicationList(tab: ApplicationTab, q: string) {
  const search = q.trim();
  return useInfiniteQuery({
    queryKey: ['applications', 'list', tab, search],
    queryFn: ({ pageParam }) => {
      const params = new URLSearchParams({ tab, limit: String(applicationsPageSize) });
      if (search) params.set('q', search);
      if (pageParam) params.set('cursor', pageParam);
      return api(`/applications?${params}`, applicationsPageSchema);
    },
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
    placeholderData: keepPreviousData,
  });
}

export function useApplication(id: number) {
  return useQuery({
    queryKey: ['applications', 'detail', id],
    queryFn: () => api(`/applications/${id}`, applicationDetailSchema),
  });
}

type ApproveBody = z.infer<typeof approveApplicationSchema>;

// Approve returns the attempt that will submit, which may have a new id.
export function useApprove(id: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: ApproveBody) =>
      api(`/applications/${id}/approve`, applicationListItemSchema, { method: 'POST', body: JSON.stringify(body) }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['applications'] }),
  });
}

export function useCancel(id: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api(`/applications/${id}/cancel`, z.unknown(), { method: 'POST' }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['applications'] });
      queryClient.invalidateQueries({ queryKey: ['matches'] });
    },
  });
}

export function useSaveDrafts(id: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (changes: { id: number; patch: PatchApplicationDraft }[]) =>
      Promise.all(
        changes.map((c) =>
          api(`/applications/${id}/drafts/${c.id}`, applicationDraftSchema, {
            method: 'PATCH',
            body: JSON.stringify(c.patch),
          }),
        ),
      ),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['applications'] }),
  });
}

export function useUploadCoverLetter(id: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (file: { blob: Blob; name: string }) => {
      const form = new FormData();
      form.append('file', file.blob, file.name);
      return api(`/applications/${id}/cover-letter`, z.unknown(), { method: 'PUT', body: form });
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['applications', 'detail', id] }),
  });
}

export function useRetry() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => api(`/applications/${id}/retry`, applicationListItemSchema, { method: 'POST' }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['applications'] }),
  });
}

export function useDismiss() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => api(`/applications/${id}/dismiss`, z.unknown(), { method: 'POST' }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['applications'] }),
  });
}

// Settles an unclear attempt: the user checked their email or the company's site.
export function useResolve() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, submitted }: { id: number; submitted: boolean }) =>
      api(`/applications/${id}/resolve`, applicationListItemSchema, { method: 'POST', body: JSON.stringify({ submitted }) }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['applications'] }),
  });
}
