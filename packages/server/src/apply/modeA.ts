import type { ApprovedAnswers } from '@callback/shared';
import type { ApplyOutcome, Ctx } from './context.js';
import { autoWalk } from './autoWalk.js';
import type { FormQuestion } from './formReader.js';
import { answersOf, draftFor, needsYou, needsYouMessage } from './screens.js';

const awaiting: ApplyOutcome = { outcome: 'awaitingApproval' };

/**
 * First pass: required fields block Next, so walk the form filling drafts (Core records every
 * question it drafts), stop before Submit and let the user review in the app.
 */
function reviewPass(ctx: Ctx, forYou: FormQuestion[]): Promise<ApplyOutcome> {
  return autoWalk(ctx, {
    async answer(screen) {
      const drafts = await draftFor(ctx, screen.questions);
      return { answers: answersOf(drafts), needsYou: needsYou(screen.questions, drafts) };
    },
    // Core saved these as null drafts, so the review screen shows them as Needs you; the next pass gets further.
    async needsYou(questions) {
      forYou.push(...questions);
      return awaiting;
    },
    // The user can answer the blocking question in review; the next pass gets further.
    stuck: () => awaiting,
    atFinal: awaiting,
  });
}

/** Second pass: fill only approved answers. A question nobody approved sends it back to review. */
function approvedPass(ctx: Ctx, approved: ApprovedAnswers['answers']): Promise<ApplyOutcome> {
  const byQuestion = new Map(approved.map((a) => [a.question, a.answer]));
  return autoWalk(ctx, {
    async answer(screen) {
      const fresh = screen.questions.filter((q) => q.kind !== 'file' && !byQuestion.has(q.label));
      if (fresh.length > 0) {
        await draftFor(ctx, fresh);
        return { stop: awaiting };
      }
      // Every question here was approved by the user, so nothing is left for Core to draft.
      return { answers: new Map(screen.questions.map((q) => [q.name, byQuestion.get(q.label) ?? ''])), needsYou: [] };
    },
    needsYou: async () => ({ outcome: 'handoff', handoff: 'newQuestions' }),
    stuck: () => ({ outcome: 'handoff', handoff: 'newQuestions' }),
    atFinal: null,
  });
}

/** Approval re-sends the same apply job; Core's saved answers say which pass this is. */
export async function walkA(ctx: Ctx): Promise<ApplyOutcome> {
  const { appliedAt, answers } = await ctx.core.approvedAnswers(ctx.applicationId);
  if (appliedAt) return { outcome: 'alreadySubmitted' };
  const forYou: FormQuestion[] = [];
  const outcome = answers.length > 0 ? await approvedPass(ctx, answers) : await reviewPass(ctx, forYou);
  if (outcome.outcome === 'awaitingApproval') {
    const left = forYou.length ? `. ${needsYouMessage(forYou)}` : '';
    await ctx.report('waitingForYou', `Answers are ready for you to review${left}`);
  }
  return outcome;
}
