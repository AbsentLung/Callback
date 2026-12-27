import type { ApplicationDraft } from '@callback/shared';
import { useState } from 'react';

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
    // Submit unlocks once every question has an answer.
    unanswered: drafts.filter((d) => !values[d.id]?.answer.trim()).length,
  };
}
