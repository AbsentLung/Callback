import {
  companySchema,
  companySizeSchema,
  locationSchema,
  marketSchema,
  namedExclusionsSchema,
  searchProfileViewSchema,
  skillSchema,
  sourceSchema,
  type PutSearchProfile,
} from '@callback/shared';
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

export type Named = { id: number; name: string };

// Full lists; company sizes show their label as the name, like the profile view does.
const picklists = {
  markets: () => api('/markets', z.array(marketSchema)),
  sources: () => api('/sources', z.array(sourceSchema)),
  companySizes: async () =>
    (await api('/company-sizes', z.array(companySizeSchema))).map((s) => ({ id: s.id, name: s.label })),
};

export function usePicklist(kind: keyof typeof picklists) {
  return useQuery<Named[]>({ queryKey: ['picklist', kind], queryFn: picklists[kind], staleTime: Infinity });
}

const searchable = { companies: z.array(companySchema), skills: z.array(skillSchema) };

export function useNamedSearch(kind: keyof typeof searchable, q: string) {
  const search = q.trim();
  return useQuery<Named[]>({
    queryKey: ['picklist', kind, search],
    queryFn: () => api(`/${kind}?q=${encodeURIComponent(search)}`, searchable[kind]),
    enabled: search !== '',
    placeholderData: keepPreviousData,
  });
}

export function useParseExclusions(id: number) {
  return useMutation({
    mutationFn: (text: string) =>
      api(`/search-profiles/${id}/exclusions/parse`, namedExclusionsSchema, { method: 'POST', body: JSON.stringify({ text }) }),
  });
}
