import type { ApplicationListItem } from '@callback/shared';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { formatDay, placeAndSalary } from '../format';
import { colors } from '../theme';

type Props = { application: ApplicationListItem; selected: boolean; onSelect: () => void };

export function ApplicationRow({ application: a, selected, onSelect }: Props) {
  return (
    <Pressable
      onPress={onSelect}
      accessibilityRole="button"
      accessibilityLabel={`${a.companyName} · ${a.title}`}
      accessibilityState={{ selected }}
      style={[styles.row, selected && styles.selected]}
    >
      <View style={styles.top}>
        <Text style={styles.title}>
          {a.companyName} · {a.title}
        </Text>
        <Text style={styles.muted}>{a.appliedAt ? `${formatDay(a.appliedAt)} · ${a.mode}` : a.mode}</Text>
      </View>
      <Text style={styles.muted}>{placeAndSalary(a.location, a.salaryMin, a.salaryMax)}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { borderWidth: 1, borderColor: colors.border, borderRadius: 14, padding: 16, gap: 8, backgroundColor: '#fff' },
  selected: { backgroundColor: colors.selected },
  top: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
  title: { fontSize: 17, color: colors.text, flexShrink: 1 },
  muted: { color: colors.muted },
});
