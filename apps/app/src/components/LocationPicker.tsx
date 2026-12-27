import type { Location } from '@callback/shared';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useLocationSearch } from '../api/searchProfiles';
import { colors } from '../theme';

// "Manhattan · New York City": the place and its nearest parent.
export const placeLabel = (l: Location) => (l.path[0] ? `${l.name} · ${l.path[0]}` : l.name);

export function LocationPicker({ chosen, onPick }: { chosen: Location[]; onPick: (place: Location) => void }) {
  const [q, setQ] = useState('');
  const results = (useLocationSearch(q).data ?? []).filter((l) => !chosen.some((c) => c.id === l.id));
  return (
    <View style={styles.wrap}>
      <TextInput
        value={q}
        onChangeText={setQ}
        placeholder="🔍 Search places"
        placeholderTextColor={colors.muted}
        accessibilityLabel="Search places"
        style={styles.input}
      />
      {q.trim() !== '' && (
        <View style={styles.results} accessibilityLabel="Place results">
          {results.length === 0 && <Text style={styles.muted}>No places found</Text>}
          {results.map((place) => (
            <Pressable
              key={place.id}
              onPress={() => {
                onPick(place);
                setQ('');
              }}
              accessibilityRole="button"
              accessibilityLabel={`Add ${placeLabel(place)}`}
              style={styles.result}
            >
              <Text>{placeLabel(place)}</Text>
            </Pressable>
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { zIndex: 10 },
  input: { borderWidth: 1, borderColor: colors.border, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 6, minWidth: 240, fontSize: 15 },
  results: {
    position: 'absolute',
    top: '100%',
    left: 0,
    minWidth: 280,
    marginTop: 4,
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    paddingVertical: 4,
  },
  result: { paddingHorizontal: 12, paddingVertical: 8 },
  muted: { color: colors.muted, paddingHorizontal: 12, paddingVertical: 8 },
});
