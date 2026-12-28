import type { DraftAnswer } from './coreClient.js';
import type { FormQuestion } from './formReader.js';

const attestationLabel = /\b(agree|certify|attest|acknowledge|consent|confirm|declare|affirm|authori[sz]e|understand|have read)\b/i;

const choiceKinds: FormQuestion['kind'][] = ['choice', 'radio', 'checkboxes', 'select', 'combobox'];

/**
 * A checkbox that makes the user promise or certify something, or a choice whose question or options do
 * (Yes/No "Do you certify…", Lever's "Yes, I consent" to AI notetakers).
 */
export function isAttestation(q: FormQuestion): boolean {
  if (q.kind === 'checkbox') return attestationLabel.test(q.label);
  if (!choiceKinds.includes(q.kind)) return false;
  return attestationLabel.test(q.label) || q.options.some((o) => attestationLabel.test(o));
}

/**
 * Attestations are ticked only from a saved answer, never from a generated draft, in every mode.
 * A generated one becomes a null draft, so it needs the user like any question Core couldn't answer.
 */
export function guardAttestation(q: FormQuestion, draft: DraftAnswer): DraftAnswer {
  return isAttestation(q) && draft.source !== 'answerBank' ? { ...draft, answer: null } : draft;
}
