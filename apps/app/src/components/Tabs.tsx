import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors } from '../theme';

type Tab<K extends string> = { key: K; label: string; count?: number };

type Props<K extends string> = {
  tabs: Tab<K>[];
  active: K;
  onChange: (key: K) => void;
};

export function Tabs<K extends string>({ tabs, active, onChange }: Props<K>) {
  return (
    <View style={styles.row} accessibilityRole="tablist">
      {tabs.map((tab) => {
        const selected = tab.key === active;
        return (
          <Pressable
            key={tab.key}
            onPress={() => onChange(tab.key)}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            style={[styles.tab, selected && styles.selected]}
          >
            <Text style={[styles.label, !selected && styles.muted]}>
              {tab.count === undefined ? tab.label : `${tab.label} (${tab.count})`}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 28 },
  tab: { paddingBottom: 6, borderBottomWidth: 2, borderColor: 'transparent' },
  selected: { borderColor: colors.text },
  label: { fontSize: 17, color: colors.text },
  muted: { color: colors.muted },
});
