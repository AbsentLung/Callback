import { StyleSheet, Text, View } from 'react-native';
import { colors } from '../theme';
import { Button } from './Button';

type Props = {
  mode: string;
  unanswered: number;
  busy: boolean;
  error: string | null;
  onCancel: () => void;
  onSaveForLater: () => void;
  onApprove: () => void;
};

export function ReviewFooter({ mode, unanswered, busy, error, onCancel, onSaveForLater, onApprove }: Props) {
  return (
    <View style={styles.footer}>
      <View style={styles.hints}>
        <Text style={styles.muted}>
          {unanswered > 0
            ? `Submit unlocks once every "needs you" question has an answer (${unanswered} left).`
            : 'Every question has an answer.'}
        </Text>
        <Text style={styles.muted}>Save for later puts it in Needs you. Mode {mode}.</Text>
        {error && <Text style={styles.error}>{error}</Text>}
      </View>
      <View style={styles.buttons}>
        <Button label="Cancel" onPress={onCancel} disabled={busy} />
        <Button label="Save for later" onPress={onSaveForLater} disabled={busy} />
        <Button label="Approve & submit" variant="primary" onPress={onApprove} disabled={busy || unanswered > 0} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  footer: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 16, flexWrap: 'wrap', borderTopWidth: 1, borderColor: colors.border, paddingTop: 16 },
  hints: { gap: 4, flexShrink: 1 },
  buttons: { flexDirection: 'row', gap: 12 },
  muted: { color: colors.muted },
  error: { color: '#c92a2a' },
});
