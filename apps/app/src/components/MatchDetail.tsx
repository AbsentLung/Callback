import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useMatch } from '../api/matches';
import { jobMeta, postedAgo } from '../format';
import { useMatchActions } from '../hooks/useMatchActions';
import { colors } from '../theme';
import { ApplyButton } from './ApplyButton';
import { Button } from './Button';
import { VoteButtons } from './VoteButtons';

export function MatchDetail({ matchId }: { matchId: number }) {
  const { data: match, error } = useMatch(matchId);
  const actions = useMatchActions();
  if (error) return <Text style={styles.error}>Couldn’t load this job: {error.message}</Text>;
  if (!match) return null;
  const { job } = match;
  const score = Math.round(match.score);
  const open = match.state !== 'skipped' && match.state !== 'applied';

  return (
    <View style={styles.pane} accessibilityLabel="Job details">
      <ScrollView contentContainerStyle={styles.body}>
        <Text style={styles.title} accessibilityRole="header">
          {job.company.name} · {job.title}
        </Text>
        <Text style={styles.meta}>
          {jobMeta(job)} · {postedAgo(job.firstSeen)}
        </Text>
        {match.fitNote && (
          <View style={styles.fit}>
            <Text style={styles.heading}>Why it fits · {score}</Text>
            <Text>{match.fitNote}</Text>
          </View>
        )}
        <Text style={styles.heading}>About the role</Text>
        <Text style={styles.summary}>{job.summary ?? 'No description saved for this job.'}</Text>
        {actions.applyError && <Text style={styles.error}>{actions.applyError.message}</Text>}
      </ScrollView>

      <View style={styles.actions}>
        <VoteButtons vote={match.vote} onVote={(vote) => actions.vote(match, vote)} />
        <View style={styles.spacer} />
        {open && match.state !== 'saved' && <Button label="Save" onPress={() => actions.save(match)} />}
        {open && <Button label="Skip" onPress={() => actions.skip(match)} />}
        {match.state !== 'applied' && <ApplyButton onApply={(mode) => actions.apply(match, mode)} />}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  pane: { flex: 1, borderWidth: 1, borderColor: colors.border, borderRadius: 24, padding: 24 },
  body: { gap: 14 },
  title: { fontSize: 24, color: colors.text },
  meta: { fontSize: 15, color: colors.muted },
  fit: {
    backgroundColor: colors.selected,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    padding: 16,
    gap: 6,
  },
  heading: { fontSize: 17, color: colors.text, fontWeight: '500' },
  summary: { fontSize: 15, lineHeight: 22, color: colors.text },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingTop: 16, zIndex: 10 },
  spacer: { flex: 1 },
  error: { color: '#c92a2a' },
});
