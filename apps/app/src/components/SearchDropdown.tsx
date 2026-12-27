import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { colors } from '../theme';

type Props<T extends { id: number }> = {
  label: string;
  placeholder: string;
  // The caller owns the text and runs the search for it.
  q: string;
  onChangeQ: (q: string) => void;
  results: T[];
  itemLabel: (item: T) => string;
  onPick: (item: T) => void;
};

// A search field with a results list under it; picking clears the field.
export function SearchDropdown<T extends { id: number }>({ label, placeholder, q, onChangeQ, results, itemLabel, onPick }: Props<T>) {
  return (
    <View style={styles.wrap}>
      <TextInput
        value={q}
        onChangeText={onChangeQ}
        placeholder={placeholder}
        placeholderTextColor={colors.muted}
        accessibilityLabel={label}
        style={styles.input}
      />
      {q.trim() !== '' && (
        <View style={styles.results}>
          {results.length === 0 && <Text style={styles.muted}>Nothing found</Text>}
          {results.map((item) => (
            <Pressable
              key={item.id}
              onPress={() => {
                onPick(item);
                onChangeQ('');
              }}
              accessibilityRole="button"
              accessibilityLabel={`Add ${itemLabel(item)}`}
              style={styles.result}
            >
              <Text>{itemLabel(item)}</Text>
            </Pressable>
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { zIndex: 10 },
  input: { borderWidth: 1, borderColor: colors.border, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 6, minWidth: 200, fontSize: 15 },
  results: {
    position: 'absolute',
    top: '100%',
    left: 0,
    minWidth: 260,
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
