import type { Match } from '@callback/shared';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { jobMeta } from '../format';
import { colors } from '../theme';
import { Button } from './Button';

type Props = {
  match: Match;
  selected: boolean;
  onSelect: () => void;
  onVote: (vote: 1 | -1 | null) => void;
  onSkip: () => void;
  onApply: () => void;
};

export function MatchCard({ match, selected, onSelect, onVote, onSkip, onApply }: Props) {
  const { job } = match;
  const title = `${job.company.name} · ${job.title}`;
  // Pressing the active vote again clears it.
  const vote = (v: 1 | -1) => onVote(match.vote === v ? null : v);
  return (
    <Pressable
      onPress={onSelect}
      accessibilityLabel={title}
      accessibilityState={{ selected }}
      style={[styles.card, selected && styles.selected]}
    >
      <View style={styles.header}>
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.score} accessibilityLabel={`Score ${Math.round(match.score)}`}>
          {Math.round(match.score)}
        </Text>
      </View>
      <Text style={styles.meta}>{jobMeta(job)}</Text>
      {match.fitNote && <Text style={styles.note}>“{match.fitNote}”</Text>}
      <View style={styles.actions}>
        <Pressable onPress={() => vote(1)} accessibilityLabel="Thumbs up" accessibilityState={{ selected: match.vote === 1 }}>
          <Text style={[styles.vote, match.vote !== 1 && styles.unvoted]}>👍</Text>
        </Pressable>
        <Pressable onPress={() => vote(-1)} accessibilityLabel="Thumbs down" accessibilityState={{ selected: match.vote === -1 }}>
          <Text style={[styles.vote, match.vote !== -1 && styles.unvoted]}>👎</Text>
        </Pressable>
        <View style={styles.spacer} />
        {match.state !== 'skipped' && match.state !== 'applied' && (
          <Button label="Skip" onPress={onSkip} accessibilityLabel={`Skip ${title}`} />
        )}
        {match.state !== 'applied' && (
          <Button label="Apply" variant="primary" onPress={onApply} accessibilityLabel={`Apply to ${title}`} />
        )}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    padding: 16,
    gap: 8,
    backgroundColor: '#fff',
  },
  selected: { backgroundColor: colors.selected, borderWidth: 2 },
  header: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
  title: { fontSize: 17, color: colors.text, flexShrink: 1 },
  score: {
    fontSize: 15,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 16,
    paddingHorizontal: 10,
    paddingVertical: 2,
  },
  meta: { fontSize: 14, color: colors.muted },
  note: { fontSize: 14, color: colors.text },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 4 },
  vote: { fontSize: 20 },
  unvoted: { opacity: 0.35 },
  spacer: { flex: 1 },
});
