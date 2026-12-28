import type { Match } from '@callback/shared';
import { router } from 'expo-router';
import { useApply, useNotInterested, useUpdateMatch } from '../api/matches';
import type { ApplyMode } from '../api/schemas';

// One place for what a card, the detail pane and the keyboard can do to a match.
export function useMatchActions() {
  const updateMatch = useUpdateMatch();
  const notInterested = useNotInterested();
  const apply = useApply();
  return {
    // Pressing the active vote again clears it.
    vote: (match: Match, vote: 1 | -1) =>
      updateMatch.mutate({ id: match.id, vote: match.vote === vote ? null : vote }),
    skip: (match: Match) => notInterested.mutate(match.id),
    save: (match: Match) => updateMatch.mutate({ id: match.id, state: 'saved' }),
    apply: (match: Match, mode?: ApplyMode) =>
      apply.mutate(
        { matchId: match.id, mode },
        { onSuccess: (application) => router.push(`/apply/${application.id}`) },
      ),
    applyError: apply.error,
  };
}
