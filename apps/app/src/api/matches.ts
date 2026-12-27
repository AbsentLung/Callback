import { matchDetailSchema, matchesPageSchema, matchSchema, type PatchMatch } from '@callback/shared';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { api } from './client';
import {
  applyResponseSchema,
  searchProfilesPageSchema,
  type ApplyMode,
  type MatchState,
} from './schemas';

export function useSearchProfiles() {
  return useQuery({
    queryKey: ['searchProfiles'],
    queryFn: () => api('/search-profiles', searchProfilesPageSchema),
  });
}

export function useMatches(searchProfileId: number | undefined, state: MatchState) {
  return useQuery({
    queryKey: ['matches', searchProfileId, state],
    queryFn: () => api(`/search-profiles/${searchProfileId}/matches?state=${state}`, matchesPageSchema),
    enabled: searchProfileId !== undefined,
    placeholderData: keepPreviousData,
  });
}

export function useMatch(id: number | undefined) {
  return useQuery({
    queryKey: ['matches', 'detail', id],
    queryFn: () => api(`/matches/${id}`, matchDetailSchema),
    enabled: id !== undefined,
  });
}

export function useUpdateMatch() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...body }: PatchMatch & { id: number }) =>
      api(`/matches/${id}`, matchSchema, { method: 'PATCH', body: JSON.stringify(body) }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['matches'] }),
  });
}

export function useRefresh() {
  return useMutation({
    mutationFn: (searchProfileId: number) =>
      api(`/search-profiles/${searchProfileId}/refresh`, z.unknown(), { method: 'POST' }),
  });
}

export function useApply() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ matchId, mode }: { matchId: number; mode?: ApplyMode }) =>
      api(`/matches/${matchId}/apply`, applyResponseSchema, {
        method: 'POST',
        body: JSON.stringify(mode ? { mode } : {}),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['matches'] });
      queryClient.invalidateQueries({ queryKey: ['applications'] });
    },
  });
}
