import { Link } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useApplications } from '../api/applications';
import { colors } from '../theme';

export function TopBar() {
  const needsYou = useApplications('needsYou').data?.counts.needsYou;
  return (
    <View style={styles.bar}>
      <Text style={styles.brand}>Callback</Text>
      <Link href="/matches" style={styles.nav}>Matches</Link>
      <Link href="/applications" style={styles.nav}>Applications</Link>
      <Link href="/search-profiles" style={styles.nav}>Search profiles</Link>
      <Link href="/watched-companies" style={styles.nav}>Companies to watch</Link>
      <Link href="/profile" style={styles.nav}>Profile</Link>
      <Link href="/answers" style={styles.nav}>Answers</Link>
      <View style={styles.spacer} />
      {needsYou !== undefined && needsYou > 0 && (
        <Link href="/applications?tab=needsYou" asChild>
          <Pressable style={styles.needsYou}>
            <Text>Needs you ({needsYou})</Text>
          </Pressable>
        </Link>
      )}
      <Link href="/settings" asChild>
        <Pressable style={styles.button} accessibilityLabel="Settings">
          <Text>⚙</Text>
        </Pressable>
      </Link>
    </View>
  );
}

const button = {
  borderWidth: 1,
  borderColor: colors.border,
  borderRadius: 8,
  paddingHorizontal: 14,
  paddingVertical: 8,
};

// Link asChild passes styles through Slot, which wants a single style object, not an array.
const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 24,
    paddingHorizontal: 24,
    paddingVertical: 12,
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderColor: colors.border,
  },
  brand: { fontSize: 22, fontWeight: '600', color: colors.text },
  nav: { fontSize: 16, color: colors.text },
  spacer: { flex: 1 },
  button,
  needsYou: { ...button, backgroundColor: colors.attention },
});
