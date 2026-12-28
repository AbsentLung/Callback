import { QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { http, HttpResponse } from 'msw/http';
import type { ReactNode } from 'react';
import { db } from '../mocks/db';
import { server } from '../mocks/server';
import { API_URL } from './client';
import { education, usePutSkill, useRemoveSkill, useSaveProfile, useSkills, useUploadResume, workHistory } from './profile';
import { createQueryClient } from './queryClient';

// One client per test, so a mutation's invalidation reaches the other hooks.
let client = createQueryClient();
beforeEach(() => {
  client = createQueryClient();
});
afterEach(() => client.clear());
function wrapper({ children }: { children: ReactNode }) {
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}
// RNTL 14's renderHook is async.
const hook = async <T,>(use: () => T) => (await renderHook(use, { wrapper })).result;

it('Save sends Basics then Questions', async () => {
  const save = await hook(useSaveProfile);
  await act(() => save.current.mutateAsync({ basics: { fullName: 'Joey Bennett' }, questions: { ...db.questions, desiredSalary: 210_000 } }));
  expect(db.me.fullName).toBe('Joey Bennett');
  expect(db.questions.desiredSalary).toBe(210_000);
});

it('Save names the part that failed', async () => {
  server.use(http.put(`${API_URL}/me/questions`, () => HttpResponse.json({ error: 'Core is down' }, { status: 500 })));
  const save = await hook(useSaveProfile);
  await act(() => save.current.mutateAsync({ basics: { fullName: 'Joey Bennett' }, questions: db.questions }).catch(() => undefined));
  await waitFor(() => expect(save.current.error).toMatchObject({ part: 'questions', message: 'Core is down' }));
  expect(db.me.fullName).toBe('Joey Bennett');
});

it('posting a skill again changes its years; removing drops it', async () => {
  const skills = await hook(useSkills);
  const put = await hook(usePutSkill);
  const remove = await hook(useRemoveSkill);
  await act(() => put.current.mutateAsync({ skillId: 2, years: 9 }));
  await act(() => put.current.mutateAsync({ name: 'Redis', years: 4 }));
  await act(() => remove.current.mutateAsync(3));
  await waitFor(() => expect(skills.current.data?.map((s) => `${s.name} ${s.years}`)).toEqual(['Redis 4', 'TypeScript 9']));
});

it('adds, edits and removes work history and education', async () => {
  const save = await hook(workHistory.useSave);
  const remove = await hook(education.useRemove);
  await act(() => save.current.mutateAsync({ fields: { company: 'Ramp', title: 'Staff Engineer', startDate: '2025-07-01', endDate: null } }));
  await act(() => save.current.mutateAsync({ id: 1, fields: { company: 'Northwind Labs', title: 'Staff Engineer', startDate: '2018-04-01', endDate: '2024-09-30' } }));
  await act(() => remove.current.mutateAsync(1));
  expect(db.workHistory.map((w) => `${w.company} · ${w.title}`)).toEqual([
    'Northwind Labs · Staff Engineer', 'Contoso · Software Engineer', 'Ramp · Staff Engineer',
  ]);
  expect(db.education).toEqual([]);
});

it('uploading a resume returns /me with its name and date', async () => {
  const upload = await hook(useUploadResume);
  const me = await act(() => upload.current.mutateAsync({ blob: new Blob(['%PDF'], { type: 'application/pdf' }), name: 'New.pdf' }));
  expect(me).toMatchObject({ hasResume: true, resumeName: 'New.pdf' });
  expect(me.resumeUploadedAt).not.toBeNull();
});
