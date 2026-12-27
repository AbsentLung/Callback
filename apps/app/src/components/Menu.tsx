import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors } from '../theme';

type Item = { key: string; label: string };

type Props = {
  trigger: (open: () => void) => ReactNode;
  items: Item[];
  onSelect: (key: string) => void;
  // For triggers near the bottom of the screen.
  opensUp?: boolean;
};

// A small dropdown; React Native has no native select on web.
export function Menu({ trigger, items, onSelect, opensUp }: Props) {
  const [open, setOpen] = useState(false);
  return (
    <View style={styles.anchor}>
      {trigger(() => setOpen((o) => !o))}
      {open && (
        <View style={[styles.menu, opensUp ? styles.up : styles.down]} accessibilityRole="menu">
          {items.map((item) => (
            <Pressable
              key={item.key}
              accessibilityRole="menuitem"
              style={styles.item}
              onPress={() => {
                setOpen(false);
                onSelect(item.key);
              }}
            >
              <Text style={styles.label}>{item.label}</Text>
            </Pressable>
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  anchor: { position: 'relative', zIndex: 10 },
  menu: {
    position: 'absolute',
    minWidth: 280,
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    paddingVertical: 4,
  },
  down: { top: '100%', marginTop: 4 },
  up: { bottom: '100%', right: 0, marginBottom: 4 },
  item: { paddingHorizontal: 14, paddingVertical: 8 },
  label: { fontSize: 15, color: colors.text },
});
