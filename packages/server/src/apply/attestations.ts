import type { DraftAnswer } from './coreClient.js';
import type { FormQuestion } from './formReader.js';

const attestationLabel = /\b(agree|certify|attest|acknowledge|consent|confirm|declare|affirm|authori[sz]e|understand|have read)\b/i;

/** A checkbox, or a Yes/No button group, that makes the user promise or certify something. */
export function isAttestation(q: FormQuestion): boolean {
  return (q.kind === 'checkbox' || q.kind === 'choice') && attestationLabel.test(q.label);
}

/**
 * Attestations are ticked only from a saved answer, never from a generated draft, in every mode.
 * A generated one becomes a null draft, so it needs the user like any question Core couldn't answer.
 */
export function guardAttestation(q: FormQuestion, draft: DraftAnswer): DraftAnswer {
  return isAttestation(q) && draft.source !== 'answerBank' ? { ...draft, answer: null } : draft;
}
