import type { ApplicationDetail } from '@callback/shared';
import { Link, useLocalSearchParams } from 'expo-router';
import { Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useApplication } from '../../api/applications';
import { DraftCard } from '../../components/DraftCard';
import { useReviewAnswers } from '../../review';
import { colors } from '../../theme';

export default function ApplyScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data: application, error } = useApplication(Number(id));
  if (error) return <Text style={styles.error}>Couldn’t load this application: {error.message}</Text>;
  if (!application) return null;
  // Keyed so a different application starts from its own drafts.
  return <Review key={application.id} application={application} />;
}

function Review({ application }: { application: ApplicationDetail }) {
  const { drafts } = application;
  const review = useReviewAnswers(drafts);

  return (
    <ScrollView contentContainerStyle={styles.screen}>
      <View style={styles.header}>
        <Link href="/matches" style={styles.link}>
          ← Back to matches
        </Link>
        <Text style={styles.title} accessibilityRole="header">
          Apply · {application.companyName} · {application.title}
        </Text>
        <Pressable onPress={() => Linking.openURL(application.url)} accessibilityRole="link">
          <Text style={styles.link}>Open posting ↗</Text>
        </Pressable>
      </View>

      <View style={styles.files}>
        <View style={styles.file}>
          <Text>📄 Resume: from your profile</Text>
        </View>
        <View style={[styles.file, styles.dashed]}>
          <Text style={styles.muted}>{application.hasCoverLetter ? 'Cover letter attached' : 'No cover letter'}</Text>
        </View>
      </View>

      {drafts.length === 0 ? (
        <Text style={styles.muted}>No questions to review.</Text>
      ) : (
        <>
          <Text style={styles.heading}>Questions ({drafts.length})</Text>
          {drafts.map((draft, index) => (
            <DraftCard
              key={draft.id}
              number={index + 1}
              draft={draft}
              value={review.values[draft.id] ?? { answer: '', saveToBank: draft.saveToBank }}
              onChangeAnswer={(answer) => review.setAnswer(draft.id, answer)}
              onToggleSave={() => review.toggleSave(draft.id)}
            />
          ))}
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { padding: 24, gap: 20, maxWidth: 960, width: '100%', alignSelf: 'center' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap' },
  title: { fontSize: 20, color: colors.text },
  link: { color: colors.link, fontSize: 16 },
  files: { flexDirection: 'row', gap: 16, flexWrap: 'wrap' },
  file: { flex: 1, minWidth: 260, borderWidth: 1, borderColor: colors.border, borderRadius: 12, padding: 14 },
  dashed: { borderStyle: 'dashed' },
  heading: { fontSize: 18, color: colors.text },
  muted: { color: colors.muted },
  error: { color: '#c92a2a', padding: 24 },
});
