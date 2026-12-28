import {
  type AddUserSkill, type createEducationSchema, type Location, locationSchema, type ResumeParseResult, type createWorkHistorySchema, educationSchema, meViewSchema, type PatchMe, resumeParseResultSchema, userQuestionsSchema,
  type UserQuestions, userSkillSchema, workHistorySchema,
} from '@callback/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { api } from './client';

const json = (method: string, body: unknown): RequestInit => ({ method, body: JSON.stringify(body) });

export function useQuestions() {
  return useQuery({ queryKey: ['me', 'questions'], queryFn: () => api('/me/questions', userQuestionsSchema) });
}

// Says which half failed, so the screen can tell the user what didn't save.
export class SaveError extends Error {
  constructor(readonly part: 'basics' | 'questions', cause: unknown) {
    super(cause instanceof Error ? cause.message : String(cause));
  }
}

// Save covers Basics then Questions: two calls, so a failure names its part.
export function useSaveProfile() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ basics, questions }: { basics: PatchMe; questions: UserQuestions }) => {
      const me = await api('/me', meViewSchema, json('PATCH', basics)).catch((e: unknown) => {
        throw new SaveError('basics', e);
      });
      queryClient.setQueryData(['me'], me);
      const saved = await api('/me/questions', userQuestionsSchema, json('PUT', questions)).catch((e: unknown) => {
        throw new SaveError('questions', e);
      });
      queryClient.setQueryData(['me', 'questions'], saved);
    },
  });
}

export function useUploadResume() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (file: { blob: Blob; name: string }) => {
      const form = new FormData();
      form.append('file', file.blob, file.name);
      return api('/me/resume', meViewSchema, { method: 'PUT', body: form });
    },
    onSuccess: (me) => queryClient.setQueryData(['me'], me),
  });
}

// The import names the home location only by id and name; the form needs its full path, so look it up.
async function findLocation(home: { id: number; name: string }): Promise<Location | null> {
  const found = await api(`/locations?q=${encodeURIComponent(home.name)}`, z.array(locationSchema));
  return found.find((l) => l.id === home.id) ?? null;
}

// LinkedIn's data-export ZIP in, the same proposals as resume parse out. Nothing is saved.
export function useLinkedinImport() {
  return useMutation({
    mutationFn: async (file: { blob: Blob; name: string }): Promise<{ proposals: ResumeParseResult; home: Location | null }> => {
      const form = new FormData();
      form.append('file', file.blob, file.name);
      const proposals = await api('/me/linkedin-import', resumeParseResultSchema, { method: 'POST', body: form });
      const home = proposals.homeLocation ? await findLocation(proposals.homeLocation) : null;
      return { proposals, home };
    },
  });
}

export function useParseResume() {
  return useMutation({
    mutationFn: () => api('/me/resume/parse', resumeParseResultSchema, { method: 'POST' }),
  });
}

export function useSkills() {
  return useQuery({ queryKey: ['me', 'skills'], queryFn: () => api('/me/skills', z.array(userSkillSchema)) });
}

// Posting a skill you already have updates its years, so this both adds and edits.
export function usePutSkill() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (skill: AddUserSkill) => api('/me/skills', userSkillSchema, json('POST', skill)),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['me', 'skills'] }),
  });
}

export function useRemoveSkill() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (skillId: number) => api(`/me/skills/${skillId}`, z.undefined(), { method: 'DELETE' }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['me', 'skills'] }),
  });
}

// Work history and education share one shape of routes: list, add, edit, remove.
function historyHooks<T extends z.ZodType, Fields>(path: string, schema: T) {
  const key = ['me', path];
  return {
    useList: () => useQuery({ queryKey: key, queryFn: () => api(`/me/${path}`, z.array(schema)) }),
    useSave: () => {
      const queryClient = useQueryClient();
      return useMutation({
        mutationFn: ({ id, fields }: { id?: number; fields: Fields }) =>
          id === undefined
            ? api(`/me/${path}`, schema, json('POST', fields))
            : api(`/me/${path}/${id}`, schema, json('PATCH', fields)),
        onSuccess: () => queryClient.invalidateQueries({ queryKey: key }),
      });
    },
    useRemove: () => {
      const queryClient = useQueryClient();
      return useMutation({
        mutationFn: (id: number) => api(`/me/${path}/${id}`, z.undefined(), { method: 'DELETE' }),
        onSuccess: () => queryClient.invalidateQueries({ queryKey: key }),
      });
    },
  };
}

export const workHistory = historyHooks<typeof workHistorySchema, z.infer<typeof createWorkHistorySchema>>('work-history', workHistorySchema);
export const education = historyHooks<typeof educationSchema, z.infer<typeof createEducationSchema>>('education', educationSchema);
