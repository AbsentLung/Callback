import { Link, useLocalSearchParams } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { MatchDetail } from '../../components/MatchDetail';
import { colors } from '../../theme';

// Narrow screens: the detail pane full screen.
export default function MatchScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <View style={styles.screen}>
      <Link href="/matches" style={styles.back}>
        ← Back to matches
      </Link>
      <MatchDetail matchId={Number(id)} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, padding: 16, gap: 12 },
  back: { color: colors.link, fontSize: 16 },
});
