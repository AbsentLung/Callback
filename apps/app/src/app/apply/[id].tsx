import { useLocalSearchParams } from 'expo-router';
import { Text } from 'react-native';

// Placeholder until the apply review screen's PR lands.
export default function ApplyScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <Text>Apply {id}</Text>;
}
