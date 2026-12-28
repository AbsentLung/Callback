import type { ApplicationDetail } from '@callback/shared';
import { Link, useLocalSearchParams, useRouter } from 'expo-router';
import { Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useApplication, useApprove, useCancel, useSaveDrafts } from '../../api/applications';
import { CoverLetterRow } from '../../components/CoverLetterRow';
import { DraftCard } from '../../components/DraftCard';
import { ReviewFooter } from '../../components/ReviewFooter';
import { StepTracker } from '../../components/StepTracker';
import { approvalAnswers, draftChanges, useApplyStep, useReviewAnswers } from '../../review';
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
  const router = useRouter();
  const [step, setStep] = useApplyStep(application.id, drafts.length > 0);
  const approve = useApprove(application.id);
  const cancel = useCancel(application.id);
  const saveDrafts = useSaveDrafts(application.id);
  const approved = approve.isSuccess;
  const reviewing = step === 'waitingForYou' && drafts.length > 0 && !approved;

  const onApprove = () =>
    approve.mutate({ answers: approvalAnswers(drafts, review.values) }, {
      onSuccess: (next) => (next.id === application.id ? setStep('submitting') : router.replace(`/apply/${next.id}`)),
    });
  const onCancel = () => cancel.mutate(undefined, { onSuccess: () => router.replace('/matches') });
  const onSaveForLater = () =>
    saveDrafts.mutate(draftChanges(drafts, review.values), {
      onSuccess: () => router.push('/applications?tab=needsYou'),
    });
  const error = approve.error ?? cancel.error ?? saveDrafts.error;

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

      <StepTracker current={step} />

      <View style={styles.files}>
        <View style={styles.file}>
          <Text>📄 Resume: {application.resumeName ?? 'from your profile'}</Text>
        </View>
        <CoverLetterRow applicationId={application.id} attached={application.hasCoverLetter} />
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

      {approved && <Text style={styles.muted}>Approved. Apply is submitting your answers.</Text>}
      {reviewing && (
        <ReviewFooter
          mode={application.mode}
          blankRequired={review.blankRequired}
          busy={approve.isPending || cancel.isPending || saveDrafts.isPending}
          error={error ? error.message : null}
          onCancel={onCancel}
          onSaveForLater={onSaveForLater}
          onApprove={onApprove}
        />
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
  heading: { fontSize: 18, color: colors.text },
  muted: { color: colors.muted },
  error: { color: '#c92a2a', padding: 24 },
});
