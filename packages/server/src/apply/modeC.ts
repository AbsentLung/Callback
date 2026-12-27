import type { Autopilot } from '@callback/shared';
import { autoWalk } from './autoWalk.js';
import type { ApplyOutcome, Ctx } from './context.js';
import type { DraftAnswer } from './coreClient.js';
import { draftFor, needsYou, needsYouMessage } from './screens.js';

// Q40: bank facts are high, story-based drafts medium; low never goes in unattended.
export function acceptable(draft: DraftAnswer, level: Autopilot): boolean {
  if (draft.answer === null) return false;
  if (draft.source === 'answerBank') return true;
  return level === 'confident' && draft.confidence !== 'low';
}

/** Autopilot: fill only answers that clear the user's bar; a required one that doesn't is finished by hand. */
export function walkC(ctx: Ctx): Promise<ApplyOutcome> {
  const level = ctx.autopilot ?? 'answeredOnly';
  return autoWalk(ctx, {
    async answer(screen) {
      const drafts = await draftFor(ctx, screen.questions);
      // Optional questions below the bar are left blank rather than guessed.
      return {
        answers: new Map([...drafts].flatMap(([name, d]) =>
          d.answer !== null && acceptable(d, level) ? [[name, d.answer] as const] : [])),
        needsYou: needsYou(screen.questions, drafts),
      };
    },
    // Autopilot never guesses these: the attempt goes to finish by hand, and the app shows what needs the user.
    async needsYou(questions) {
      await ctx.report('waitingForYou', `Finish this one by hand. ${needsYouMessage(questions)}`);
      return { outcome: 'handoff', handoff: 'newQuestions' };
    },
    stuck: () => ({ outcome: 'handoff', handoff: 'newQuestions' }),
    atFinal: null,
  });
}
