import { describe, expect, it } from 'vitest';
import { guardAttestation, isAttestation } from './attestations.js';
import type { FormQuestion } from './formReader.js';

const checkbox = (label: string): FormQuestion => ({ name: 'x', label, kind: 'checkbox', required: true, options: [] });

describe('attestations', () => {
  it('spots checkboxes that promise or certify something', () => {
    expect(isAttestation(checkbox('I agree to the privacy policy'))).toBe(true);
    expect(isAttestation(checkbox('I certify that the above is true'))).toBe(true);
    expect(isAttestation(checkbox('Open to relocation'))).toBe(false);
    expect(isAttestation({ ...checkbox('I agree'), kind: 'text' })).toBe(false);
  });

  it('treats a Yes/No button group that certifies something as an attestation too', () => {
    const q: FormQuestion = { ...checkbox('Do you certify that everything above is true?'), kind: 'choice', options: ['Yes', 'No'] };
    expect(isAttestation(q)).toBe(true);
    expect(guardAttestation(q, { question: q.label, answer: 'Yes', source: 'llm', confidence: 'high' }).answer).toBeNull();
    expect(isAttestation({ ...q, label: 'Can you work from our office?' })).toBe(false);
  });

  it('drops a generated answer but keeps a saved one', () => {
    const q = checkbox('I certify that the above is true');
    expect(guardAttestation(q, { question: q.label, answer: 'Yes', source: 'llm', confidence: 'high' }).answer).toBeNull();
    expect(guardAttestation(q, { question: q.label, answer: 'Yes', source: 'answerBank', confidence: 'high' }).answer).toBe('Yes');
  });
});
