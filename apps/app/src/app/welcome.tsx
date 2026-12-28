import { useRouter } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSearchProfiles } from '../api/matches';
import { useMe, useUpdateMe } from '../api/me';
import { useQuestions } from '../api/profile';
import { useCreateSearchProfile, useSearchProfile } from '../api/searchProfiles';
import { AboutYouForm } from '../components/AboutYouForm';
import { Button } from '../components/Button';
import { ProfileForm } from '../components/ProfileForm';
import { WatchedCompanies } from '../components/WatchedCompanies';
import { colors } from '../theme';

const steps = ['Resume', 'Basics', 'Search profile', 'Companies to watch'] as const;

// First-launch setup. Nothing marks it done until Finish or Skip setup saves, so closing midway brings it back.
export default function WelcomeScreen() {
  const router = useRouter();
  const me = useMe();
  const questions = useQuestions();
  const [step, setStep] = useState(0);
  const finish = useUpdateMe();
  const done = () => finish.mutate({ onboarded: true }, { onSuccess: () => router.replace('/matches') });
  const next = () => setStep((s) => s + 1);
  const error = me.error ?? questions.error;

  return (
    <ScrollView contentContainerStyle={styles.screen}>
      <View style={styles.header}>
        <Text style={styles.title} accessibilityRole="header">Welcome to Callback</Text>
        <Button label="Skip setup" onPress={done} disabled={finish.isPending} />
      </View>
      <Text style={styles.muted} accessibilityLabel="Setup step">
        Step {step + 1} of {steps.length} · {steps[step]}
      </Text>
      {finish.error && <Text style={styles.error}>Couldn’t finish setup: {finish.error.message}</Text>}
      {error && <Text style={styles.error}>Couldn’t load your profile: {error.message}</Text>}

      {/* One form for both steps, so what the resume fills in is still there on Basics. */}
      {step < 2 && me.data && questions.data && (
        <AboutYouForm me={me.data} questions={questions.data} only={step === 0 ? 'Resume' : 'Basics'} saveLabel="Next" onSaved={next} />
      )}
      {step === 2 && <SearchProfileStep onNext={next} />}
      {step === 3 && <WatchedCompanies />}

      <View style={styles.nav}>
        {step > 0 && <Button label="Back" onPress={() => setStep((s) => s - 1)} />}
        {step < 3 && <Button label="Skip this step" onPress={next} />}
        {step === 0 && <Button label="Next" variant="primary" onPress={next} />}
        {step === 3 && <Button label={finish.isPending ? 'Finishing…' : 'Finish'} variant="primary" onPress={done} disabled={finish.isPending} />}
      </View>
    </ScrollView>
  );
}

// Creates "My search" only when there's no profile yet, so Back then Next edits the same one.
function SearchProfileStep({ onNext }: { onNext: () => void }) {
  const profiles = useSearchProfiles();
  const create = useCreateSearchProfile();
  const first = profiles.data?.[0];
  const view = useSearchProfile(first?.id).data;

  if (profiles.error) return <Text style={styles.error}>Couldn’t load search profiles: {profiles.error.message}</Text>;
  if (!profiles.data) return null;
  if (!first) {
    return (
      <View style={styles.step}>
        <Text style={styles.muted}>A search profile tells Callback which jobs to look for: titles, places, salary and dealbreakers.</Text>
        {create.error && <Text style={styles.error}>Couldn’t create it: {create.error.message}</Text>}
        <View style={styles.nav}>
          <Button
            label={create.isPending ? 'Creating…' : 'Create “My search”'}
            variant="primary"
            disabled={create.isPending || create.isSuccess}
            onPress={() => create.mutate('My search')}
          />
        </View>
      </View>
    );
  }
  return (
    <View style={styles.step}>
      {view && <ProfileForm key={view.id} view={view} />}
      <View style={styles.nav}>
        <Button label="Next" variant="primary" onPress={onNext} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { padding: 24, gap: 16, maxWidth: 960, width: '100%', alignSelf: 'center' },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 },
  title: { fontSize: 22, color: colors.text },
  step: { gap: 12 },
  nav: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10, zIndex: -1 },
  muted: { color: colors.muted },
  error: { color: '#c92a2a' },
});
