import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSearchProfiles } from '../api/matches';
import { useCreateSearchProfile, useSearchProfile } from '../api/searchProfiles';
import { Button } from '../components/Button';
import { ProfileForm } from '../components/ProfileForm';
import { profileSummary } from '../format';
import { colors } from '../theme';

const twoPaneMinWidth = 900;

export default function SearchProfilesScreen() {
  const wide = useWindowDimensions().width >= twoPaneMinWidth;
  const profilesQuery = useSearchProfiles();
  const profiles = profilesQuery.data ?? [];
  const [chosenId, setChosenId] = useState<number>();
  const selectedId = chosenId ?? (wide ? profiles[0]?.id : undefined);
  const create = useCreateSearchProfile();
  const view = useSearchProfile(selectedId).data;

  const newProfile = () => create.mutate('New profile', { onSuccess: (created) => setChosenId(created.id) });

  const editor = view && view.id === selectedId && <ProfileForm key={view.id} view={view} />;
  if (!wide && selectedId !== undefined) {
    return (
      <View style={styles.screen}>
        <Button label="← Back to profiles" onPress={() => setChosenId(undefined)} />
        {editor}
      </View>
    );
  }

  return (
    <View style={[styles.screen, styles.panes]}>
      <ScrollView style={styles.list} contentContainerStyle={styles.listContent} accessibilityLabel="Search profiles">
        {profiles.map((p) => {
          const selected = wide && p.id === selectedId;
          return (
            <Pressable
              key={p.id}
              onPress={() => setChosenId(p.id)}
              accessibilityRole="button"
              accessibilityLabel={p.name}
              accessibilityState={{ selected }}
              style={[styles.card, selected && styles.selected]}
            >
              <Text style={styles.name}>{p.name}</Text>
              <Text style={styles.muted}>{profileSummary(p)}</Text>
            </Pressable>
          );
        })}
        <Pressable onPress={newProfile} disabled={create.isPending} accessibilityRole="button" style={[styles.card, styles.dashed]}>
          <Text style={styles.newLabel}>+ New profile</Text>
        </Pressable>
        {profilesQuery.error && <Text style={styles.error}>Couldn’t load search profiles: {profilesQuery.error.message}</Text>}
        {create.error && <Text style={styles.error}>{create.error.message}</Text>}
      </ScrollView>
      {wide && editor}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, padding: 24, gap: 20 },
  panes: { flexDirection: 'row', gap: 32 },
  list: { flexGrow: 0, width: 340 },
  listContent: { gap: 16 },
  card: { borderWidth: 1, borderColor: colors.border, borderRadius: 14, padding: 16, gap: 6 },
  selected: { backgroundColor: colors.selected },
  dashed: { borderStyle: 'dashed', alignItems: 'center' },
  name: { fontSize: 18, color: colors.text },
  newLabel: { fontSize: 16, color: colors.text },
  muted: { color: colors.muted },
  error: { color: '#c92a2a' },
});
