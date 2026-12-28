import { ScrollView, StyleSheet, Text } from 'react-native';
import { WatchedCompanies } from '../components/WatchedCompanies';
import { colors } from '../theme';

export default function WatchedCompaniesScreen() {
  return (
    <ScrollView contentContainerStyle={styles.screen}>
      <Text style={styles.title} accessibilityRole="header">Companies to watch</Text>
      <WatchedCompanies />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { padding: 24, gap: 16, maxWidth: 960, width: '100%', alignSelf: 'center' },
  title: { fontSize: 20, color: colors.text },
});
