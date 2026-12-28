import type { ApplicationDraft, approveApplicationSchema, PatchApplicationDraft, ProgressEvent } from '@callback/shared';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import type { z } from 'zod';
import { subscribeToProgress } from './api/progress';
import type { ApplyStep } from './components/StepTracker';

export type DraftValue = { answer: string; saveToBank: boolean };
export type TagTone = 'saved' | 'drafted' | 'notSaved' | 'needsYou';
export type DraftTag = { label: string; tone: TagTone; toggles: boolean };

export function draftTag(draft: ApplicationDraft, value: DraftValue): DraftTag {
  const save = value.saveToBank ? 'will save' : 'not saved';
  const tone: TagTone = value.saveToBank ? 'drafted' : 'notSaved';
  const typed = value.answer.trim() !== '';
  // An unchanged answer-bank answer is already in the bank, so there's nothing to toggle.
  if (draft.source === 'answerBank' && value.answer === draft.answer) {
    return { label: 'Saved answer', tone: 'saved', toggles: false };
  }
  if (!typed) return { label: `Needs you · ${save}`, tone: 'needsYou', toggles: true };
  if (draft.source === 'llm' && value.answer === draft.answer) return { label: `Drafted · ${save}`, tone, toggles: true };
  if (draft.answer === null) return { label: `Your answer · ${save}`, tone, toggles: true };
  return { label: `Edited · ${save}`, tone, toggles: true };
}

function initialValues(drafts: ApplicationDraft[]): Record<number, DraftValue> {
  return Object.fromEntries(drafts.map((d) => [d.id, { answer: d.answer ?? '', saveToBank: d.saveToBank }]));
}

// Local edits to the drafts until the user approves or saves for later.
export function useReviewAnswers(drafts: ApplicationDraft[]) {
  const [values, setValues] = useState(() => initialValues(drafts));
  const update = (id: number, change: (v: DraftValue) => DraftValue) =>
    setValues((all) => {
      const current = all[id];
      return current ? { ...all, [id]: change(current) } : all;
    });
  return {
    values,
    setAnswer: (id: number, answer: string) => update(id, (v) => ({ ...v, answer })),
    toggleSave: (id: number) => update(id, (v) => ({ ...v, saveToBank: !v.saveToBank })),
    // Only blank required questions hold back Approve; Core refuses those too.
    blankRequired: drafts.filter((d) => d.required && !values[d.id]?.answer.trim()).length,
  };
}

export function approvalAnswers(
  drafts: ApplicationDraft[],
  values: Record<number, DraftValue>,
): z.infer<typeof approveApplicationSchema>['answers'] {
  return drafts.map((d) => {
    const value = values[d.id] ?? { answer: d.answer ?? '', saveToBank: d.saveToBank };
    return { question: d.question, answer: value.answer.trim(), saveToBank: value.saveToBank };
  });
}

// Only what changed, so Save for later sends one small PATCH per edited draft.
export function draftChanges(
  drafts: ApplicationDraft[],
  values: Record<number, DraftValue>,
): { id: number; patch: PatchApplicationDraft }[] {
  return drafts.flatMap((d) => {
    const value = values[d.id];
    if (!value) return [];
    const patch: PatchApplicationDraft = {};
    if (value.answer.trim() !== (d.answer ?? '')) patch.answer = value.answer.trim();
    if (value.saveToBank !== d.saveToBank) patch.saveToBank = value.saveToBank;
    return Object.keys(patch).length > 0 ? [{ id: d.id, patch }] : [];
  });
}

// Core doesn't replay past steps, so a review opened later starts at "waiting for you".
export function useApplyStep(applicationId: number, hasDrafts: boolean) {
  const [step, setStep] = useState<ApplyStep>(hasDrafts ? 'waitingForYou' : 'opening');
  const queryClient = useQueryClient();
  useEffect(
    () =>
      subscribeToProgress(applicationId, {
        onProgress: (event: ProgressEvent) => setStep(event.step),
        // The attempt finished (submitted, cancelled, failed): reload it and the lists for the outcome.
        onEnded: () => queryClient.invalidateQueries({ queryKey: ['applications'] }),
      }),
    [applicationId, queryClient],
  );
  return [step, setStep] as const;
}
