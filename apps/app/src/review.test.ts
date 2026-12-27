import type { ApplicationDraft } from '@callback/shared';
import { draftTag } from './review';

const base: ApplicationDraft = { id: 1, question: 'Q', answer: 'Yes', source: 'answerBank', confidence: 'high', saveToBank: false };
const llm: ApplicationDraft = { ...base, answer: 'I like it.', source: 'llm', confidence: 'medium', saveToBank: true };
const blank: ApplicationDraft = { ...base, answer: null, source: null, confidence: null, saveToBank: true };

it('labels an unchanged saved answer, which cannot be toggled', () => {
  expect(draftTag(base, { answer: 'Yes', saveToBank: false })).toEqual({ label: 'Saved answer', tone: 'saved', toggles: false });
});

it('labels LLM drafts by whether they will be saved', () => {
  expect(draftTag(llm, { answer: 'I like it.', saveToBank: true })).toMatchObject({ label: 'Drafted · will save', tone: 'drafted' });
  expect(draftTag(llm, { answer: 'I like it.', saveToBank: false })).toMatchObject({ label: 'Drafted · not saved', tone: 'notSaved' });
});

it('asks for an answer until one is typed', () => {
  expect(draftTag(blank, { answer: '  ', saveToBank: true })).toMatchObject({ label: 'Needs you · will save', tone: 'needsYou' });
  expect(draftTag(blank, { answer: 'Yes', saveToBank: true })).toMatchObject({ label: 'Your answer · will save', tone: 'drafted' });
});

it('marks edited drafts and saved answers as edited', () => {
  expect(draftTag(llm, { answer: 'I really like it.', saveToBank: true }).label).toBe('Edited · will save');
  expect(draftTag(base, { answer: 'Yes, no sponsorship needed', saveToBank: false })).toMatchObject({ label: 'Edited · not saved', toggles: true });
});
