import {
  type AddBoardRequest, companyBoardSchema, type WatchCompanyRequest, watchedCompanySchema,
} from '@callback/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { api } from './client';

const key = ['watchedCompanies'];

export function useWatchedCompanies() {
  return useQuery({ queryKey: key, queryFn: () => api('/me/watched-companies', z.array(watchedCompanySchema)) });
}

// Every change refetches the list, which Core keeps sorted by name.
function useWatchMutation<V>(run: (vars: V) => Promise<unknown>) {
  const queryClient = useQueryClient();
  return useMutation({ mutationFn: run, onSuccess: () => queryClient.invalidateQueries({ queryKey: key }) });
}

export const useWatch = () =>
  useWatchMutation((body: WatchCompanyRequest) =>
    api('/me/watched-companies', watchedCompanySchema, { method: 'POST', body: JSON.stringify(body) }));

export const useUnwatch = () =>
  useWatchMutation((companyId: number) =>
    api(`/me/watched-companies/${companyId}`, z.undefined(), { method: 'DELETE' }));

export const useAddBoard = (companyId: number) =>
  useWatchMutation((body: AddBoardRequest) =>
    api(`/companies/${companyId}/boards`, companyBoardSchema, { method: 'POST', body: JSON.stringify(body) }));

export const useRemoveBoard = (companyId: number) =>
  useWatchMutation(({ sourceId, boardToken }: { sourceId: number; boardToken: string }) =>
    api(`/companies/${companyId}/boards/${sourceId}/${encodeURIComponent(boardToken)}`, z.undefined(), { method: 'DELETE' }));
