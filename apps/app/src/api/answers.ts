import { answersPageSchema, bankAnswerSchema, type PatchAnswer } from '@callback/shared';
import { keepPreviousData, useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { api } from './client';

export const answersPageSize = 25;

// Newest first; with q, Core orders by relevance across questions and answers.
export function useAnswers(q: string) {
  const search = q.trim();
  return useInfiniteQuery({
    queryKey: ['answers', search],
    queryFn: ({ pageParam }) => {
      const params = new URLSearchParams({ limit: String(answersPageSize) });
      if (search) params.set('q', search);
      if (pageParam) params.set('cursor', pageParam);
      return api(`/answers?${params}`, answersPageSchema);
    },
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
    placeholderData: keepPreviousData,
  });
}

function useAnswerMutation<T>(send: (input: T) => Promise<unknown>) {
  const queryClient = useQueryClient();
  return useMutation({ mutationFn: send, onSuccess: () => queryClient.invalidateQueries({ queryKey: ['answers'] }) });
}

export const useCreateAnswer = () =>
  useAnswerMutation((input: { question: string; answer: string }) =>
    api('/answers', bankAnswerSchema, { method: 'POST', body: JSON.stringify(input) }));

export const useUpdateAnswer = () =>
  useAnswerMutation(({ id, ...patch }: PatchAnswer & { id: number }) =>
    api(`/answers/${id}`, bankAnswerSchema, { method: 'PATCH', body: JSON.stringify(patch) }));

export const useDeleteAnswer = () =>
  useAnswerMutation((id: number) => api(`/answers/${id}`, z.unknown(), { method: 'DELETE' }));
