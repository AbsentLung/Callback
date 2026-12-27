import type { DraftAnswer } from './coreClient.js';
import type { FormQuestion } from './formReader.js';

const attestationLabel = /\b(agree|certify|attest|acknowledge|consent|confirm|declare|affirm|authori[sz]e|understand|have read)\b/i;

/** A checkbox that makes the user promise or certify something. */
export function isAttestation(q: FormQuestion): boolean {
  return q.kind === 'checkbox' && attestationLabel.test(q.label);
}

/** Attestations are ticked only from a saved answer, never from a generated draft, in every mode. */
export function guardAttestation(q: FormQuestion, draft: DraftAnswer): DraftAnswer {
  return isAttestation(q) && draft.source !== 'answerBank' ? { ...draft, answer: '' } : draft;
}
