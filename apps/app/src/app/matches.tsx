import { router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useApply, useMatches, useRefresh, useSearchProfiles, useUpdateMatch } from '../api/matches';
import type { MatchState } from '../api/schemas';
import { Button } from '../components/Button';
import { MatchCard } from '../components/MatchCard';
import { Menu } from '../components/Menu';
import { Tabs } from '../components/Tabs';
import { colors } from '../theme';

const tabLabels: Record<MatchState, string> = { new: 'New', saved: 'Saved', skipped: 'Skipped', applied: 'Applied' };

export default function MatchesScreen() {
  const profiles = useSearchProfiles().data?.items ?? [];
  const [chosenProfileId, setProfileId] = useState<number>();
  const profile = profiles.find((p) => p.id === chosenProfileId) ?? profiles[0];
  const [state, setState] = useState<MatchState>('new');
  const [selectedId, setSelectedId] = useState<number>();
  const matches = useMatches(profile?.id, state);
  const updateMatch = useUpdateMatch();
  const apply = useApply();
  const refresh = useRefresh();
  const counts = matches.data?.counts;

  const applyTo = (matchId: number) =>
    apply.mutate({ matchId }, { onSuccess: (application) => router.push(`/apply/${application.id}`) });

  return (
    <View style={styles.screen}>
      <View style={styles.toolbar}>
        <Menu
          items={profiles.map((p) => ({ key: String(p.id), label: p.name }))}
          onSelect={(key) => setProfileId(Number(key))}
          trigger={(open) => (
            <Button label={`${profile?.name ?? 'Search profile'} ▾`} onPress={open} accessibilityLabel="Choose search profile" />
          )}
        />
        <Button label="↻ Refresh" onPress={() => profile && refresh.mutate(profile.id)} disabled={!profile} />
        {refresh.isSuccess && <Text style={styles.muted}>Fetch queued</Text>}
      </View>

      <Tabs
        tabs={(Object.keys(tabLabels) as MatchState[]).map((key) => ({ key, label: tabLabels[key], count: counts?.[key] }))}
        active={state}
        onChange={setState}
      />

      {apply.error && <Text style={styles.error}>{apply.error.message}</Text>}
      {matches.error && <Text style={styles.error}>Couldn’t load matches: {matches.error.message}</Text>}

      <ScrollView contentContainerStyle={styles.list}>
        {matches.data?.items.map((match) => (
          <MatchCard
            key={match.id}
            match={match}
            selected={match.id === selectedId}
            onSelect={() => setSelectedId(match.id)}
            onVote={(vote) => updateMatch.mutate({ id: match.id, vote })}
            onSkip={() => updateMatch.mutate({ id: match.id, state: 'skipped' })}
            onApply={() => applyTo(match.id)}
          />
        ))}
        {matches.data?.items.length === 0 && <Text style={styles.muted}>Nothing here yet.</Text>}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, padding: 24, gap: 20 },
  toolbar: { flexDirection: 'row', alignItems: 'center', gap: 12, zIndex: 10 },
  list: { gap: 16, maxWidth: 760 },
  muted: { color: colors.muted },
  error: { color: '#c92a2a' },
});
