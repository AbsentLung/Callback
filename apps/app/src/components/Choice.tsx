import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors } from '../theme';

type Props<T extends string | boolean> = {
  label: string;
  options: readonly { value: T; label: string }[];
  value: T | null;
  onChange: (value: T | null) => void;
};

// One of a few answers; pressing the chosen one again clears it back to unanswered.
export function Choice<T extends string | boolean>({ label, options, value, onChange }: Props<T>) {
  return (
    <View style={styles.row} accessibilityRole="radiogroup" accessibilityLabel={label}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable
            key={String(o.value)}
            onPress={() => onChange(on ? null : o.value)}
            accessibilityRole="radio"
            accessibilityState={{ checked: on }}
            accessibilityLabel={`${label}: ${o.label}`}
            style={[styles.option, on && styles.on]}
          >
            <Text>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export const yesNo = [{ value: true, label: 'Yes' }, { value: false, label: 'No' }] as const;

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  option: { borderWidth: 1, borderColor: colors.border, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6 },
  on: { backgroundColor: colors.selected },
});
