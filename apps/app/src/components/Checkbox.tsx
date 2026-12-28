import { Pressable, StyleSheet, Text } from 'react-native';
import { colors } from '../theme';

export function Checkbox({ label, checked, onToggle }: { label: string; checked: boolean; onToggle: () => void }) {
  return (
    <Pressable onPress={onToggle} accessibilityRole="checkbox" accessibilityState={{ checked }} accessibilityLabel={label} style={styles.row}>
      <Text style={styles.box}>{checked ? '☑' : '☐'}</Text>
      <Text style={styles.label}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  box: { fontSize: 18, color: colors.text },
  label: { fontSize: 15, color: colors.text },
});
