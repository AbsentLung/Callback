import type { ApplicationDetail } from '@callback/shared';
import { Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useApplication } from '../api/applications';
import { API_URL } from '../api/client';
import { useMe } from '../api/me';
import { formatDayTime, formatSalary } from '../format';
import { colors } from '../theme';

const setupLabels: Record<ApplicationDetail['workSetup'], string | null> = {
  remote: 'Remote',
  hybrid: 'Hybrid',
  onsite: 'On-site',
  unknown: null,
};

export function ApplicationDetailPane({ applicationId }: { applicationId: number }) {
  const { data: a, error } = useApplication(applicationId);
  const me = useMe().data;
  if (error) return <Text style={styles.error}>Couldn’t load this application: {error.message}</Text>;
  if (!a) return null;

  const meta = [
    a.appliedAt ? `Applied ${formatDayTime(a.appliedAt)}` : 'Not submitted',
    `Mode ${a.mode}`,
    a.location,
    setupLabels[a.workSetup],
    formatSalary(a.salaryMin, a.salaryMax),
  ].filter(Boolean);

  return (
    <ScrollView style={styles.pane} contentContainerStyle={styles.content} accessibilityLabel="Application details">
      <View style={styles.header}>
        <Text style={styles.title} accessibilityRole="header">
          {a.companyName} · {a.title}
        </Text>
        <Pressable onPress={() => Linking.openURL(a.url)} accessibilityRole="link">
          <Text style={styles.link}>Open posting ↗</Text>
        </Pressable>
      </View>
      <Text style={styles.muted}>{meta.join(' · ')}</Text>

      {me && (
        <View style={styles.cap}>
          <Text>
            {a.companyName}: {a.capUsed} of {me.companyCapMax} applications in the last {me.companyCapDays} days
          </Text>
        </View>
      )}

      <Text style={styles.heading}>Sent with</Text>
      <View style={styles.sentWith}>
        {a.resumeName ? (
          <Pressable onPress={() => Linking.openURL(`${API_URL}/applications/${a.id}/resume`)} accessibilityRole="link">
            <Text style={styles.link}>📄 {a.resumeName} (download)</Text>
          </Pressable>
        ) : (
          <Text style={styles.muted}>No resume recorded</Text>
        )}
        <Text style={styles.muted}>Cover letter: {a.hasCoverLetter ? 'attached' : 'none'}</Text>
      </View>

      <Text style={styles.heading}>Answers sent ({a.answers.length})</Text>
      {a.answers.length === 0 && <Text style={styles.muted}>No answers sent yet.</Text>}
      {a.answers.map((answer, i) => (
        <Text key={answer.id} style={styles.answer}>
          {i + 1}. {answer.question} <Text style={styles.answerText}>{answer.answer}</Text>
        </Text>
      ))}

      <Text style={styles.heading}>Job as applied</Text>
      <Text style={styles.summary}>{a.summary ?? 'No description saved.'}</Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  pane: { flex: 1, borderWidth: 1, borderColor: colors.border, borderRadius: 20 },
  content: { padding: 24, gap: 14 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' },
  title: { fontSize: 22, color: colors.text, flexShrink: 1 },
  link: { color: colors.link, fontSize: 15 },
  muted: { color: colors.muted },
  cap: { backgroundColor: colors.attention, borderWidth: 1, borderColor: colors.border, borderRadius: 10, padding: 12, alignItems: 'center' },
  heading: { fontSize: 18, color: colors.text, marginTop: 8 },
  sentWith: { flexDirection: 'row', gap: 24, flexWrap: 'wrap' },
  answer: { color: colors.text, lineHeight: 22 },
  answerText: { color: colors.muted },
  summary: { color: colors.text, lineHeight: 22 },
  error: { color: '#c92a2a' },
});
