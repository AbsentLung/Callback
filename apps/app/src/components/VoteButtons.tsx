import { Pressable, StyleSheet, Text } from 'react-native';

type Props = { vote: 1 | -1 | null; onVote: (vote: 1 | -1) => void };

export function VoteButtons({ vote, onVote }: Props) {
  return (
    <>
      <Pressable onPress={() => onVote(1)} accessibilityLabel="Thumbs up" accessibilityState={{ selected: vote === 1 }}>
        <Text style={[styles.vote, vote !== 1 && styles.unvoted]}>👍</Text>
      </Pressable>
      <Pressable onPress={() => onVote(-1)} accessibilityLabel="Thumbs down" accessibilityState={{ selected: vote === -1 }}>
        <Text style={[styles.vote, vote !== -1 && styles.unvoted]}>👎</Text>
      </Pressable>
    </>
  );
}

const styles = StyleSheet.create({
  vote: { fontSize: 20 },
  unvoted: { opacity: 0.35 },
});
