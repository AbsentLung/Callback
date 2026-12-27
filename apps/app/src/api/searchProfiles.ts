import { locationSchema, searchProfileViewSchema, type PutSearchProfile } from '@callback/shared';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { api } from './client';

export function useSearchProfile(id: number | undefined) {
  return useQuery({
    queryKey: ['searchProfiles', 'detail', id],
    queryFn: () => api(`/search-profiles/${id}`, searchProfileViewSchema),
    enabled: id !== undefined,
  });
}

export function useCreateSearchProfile() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (name: string) =>
      api('/search-profiles', searchProfileViewSchema, { method: 'POST', body: JSON.stringify({ name, salaryFloor: 0 }) }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['searchProfiles'] }),
  });
}

export function useSaveSearchProfile(id: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: PutSearchProfile) =>
      api(`/search-profiles/${id}`, searchProfileViewSchema, { method: 'PUT', body: JSON.stringify(body) }),
    onSuccess: (saved) => {
      queryClient.setQueryData(['searchProfiles', 'detail', id], saved);
      // Saving queues a rescore, so this profile's matches will change.
      queryClient.invalidateQueries({ queryKey: ['searchProfiles'] });
      queryClient.invalidateQueries({ queryKey: ['matches'] });
    },
  });
}

export function useLocationSearch(q: string) {
  const search = q.trim();
  return useQuery({
    queryKey: ['locations', search],
    queryFn: () => api(`/locations?q=${encodeURIComponent(search)}`, z.array(locationSchema)),
    enabled: search !== '',
    placeholderData: keepPreviousData,
  });
}
