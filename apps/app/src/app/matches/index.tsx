import { matchStates, type Match } from '@callback/shared';
import { router } from 'expo-router';
import { useState } from 'react';
import { FlatList, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useMatches, useRefresh, useSearchProfiles } from '../../api/matches';
import type { MatchState } from '../../api/schemas';
import { Button } from '../../components/Button';
import { MatchCard } from '../../components/MatchCard';
import { MatchDetail } from '../../components/MatchDetail';
import { Menu } from '../../components/Menu';
import { Tabs } from '../../components/Tabs';
import { useFeedKeys } from '../../hooks/useFeedKeys';
import { useMatchActions } from '../../hooks/useMatchActions';
import { colors } from '../../theme';

const tabLabels: Record<MatchState, string> = { new: 'New', saved: 'Saved', skipped: 'Skipped', applied: 'Applied' };

// Below this width the detail pane doesn't fit; tapping a card opens it full screen instead.
const twoPaneMinWidth = 900;

export default function MatchesScreen() {
  const wide = useWindowDimensions().width >= twoPaneMinWidth;
  const profilesQuery = useSearchProfiles();
  const profiles = profilesQuery.data ?? [];
  const [chosenProfileId, setProfileId] = useState<number>();
  const profile = profiles.find((p) => p.id === chosenProfileId) ?? profiles[0];
  const [state, setState] = useState<MatchState>('new');
  const matches = useMatches(profile?.id, state);
  const items = matches.data?.pages.flatMap((page) => page.items) ?? [];
  const counts = matches.data?.pages[0]?.counts;
  const [chosenId, setChosenId] = useState<number>();
  // Falls back to the top card, e.g. after the chosen one is skipped out of the list.
  const selected = items.find((m) => m.id === chosenId) ?? items[0];
  const actions = useMatchActions();
  const refresh = useRefresh();

  const select = (match: Match) => (wide ? setChosenId(match.id) : router.push(`/matches/${match.id}`));
  const move = (step: 1 | -1) => {
    const next = items[(selected ? items.indexOf(selected) : -1) + step];
    if (next) setChosenId(next.id);
  };
  useFeedKeys({
    next: () => move(1),
    previous: () => move(-1),
    skip: () => selected && actions.skip(selected),
    apply: () => selected && actions.apply(selected),
    upvote: () => selected && actions.vote(selected, 1),
    downvote: () => selected && actions.vote(selected, -1),
  });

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
        tabs={matchStates.map((key) => ({ key, label: tabLabels[key], count: counts?.[key] }))}
        active={state}
        onChange={setState}
      />

      {actions.applyError && <Text style={styles.error}>{actions.applyError.message}</Text>}
      {profilesQuery.error && <Text style={styles.error}>Couldn’t load search profiles: {profilesQuery.error.message}</Text>}
      {matches.error && <Text style={styles.error}>Couldn’t load matches: {matches.error.message}</Text>}

      <View style={styles.panes}>
        <FlatList
          style={styles.list}
          accessibilityLabel="Matches"
          data={items}
          keyExtractor={(match) => String(match.id)}
          ItemSeparatorComponent={Separator}
          renderItem={({ item: match }) => (
            <MatchCard
              match={match}
              selected={wide && match.id === selected?.id}
              onSelect={() => select(match)}
              onVote={(vote) => actions.vote(match, vote)}
              onSkip={() => actions.skip(match)}
              onApply={() => actions.apply(match)}
            />
          )}
          onEndReached={() => {
            if (matches.hasNextPage && !matches.isFetchingNextPage) matches.fetchNextPage();
          }}
          onEndReachedThreshold={0.5}
          ListEmptyComponent={matches.data ? <Text style={styles.muted}>Nothing here yet.</Text> : undefined}
        />
        {wide && selected && <MatchDetail key={selected.id} matchId={selected.id} />}
      </View>
    </View>
  );
}

const Separator = () => <View style={styles.separator} />;

const styles = StyleSheet.create({
  screen: { flex: 1, padding: 24, gap: 20 },
  toolbar: { flexDirection: 'row', alignItems: 'center', gap: 12, zIndex: 10 },
  panes: { flex: 1, flexDirection: 'row', gap: 24 },
  list: { flex: 1, maxWidth: 760 },
  separator: { height: 16 },
  muted: { color: colors.muted },
  error: { color: '#c92a2a' },
});
