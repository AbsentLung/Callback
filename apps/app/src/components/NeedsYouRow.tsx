import type { ApplicationListItem } from '@callback/shared';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors } from '../theme';
import { Button } from './Button';

type Props = {
  application: ApplicationListItem;
  selected: boolean;
  busy: boolean;
  onSelect: () => void;
  onResume: () => void;
  onDismiss: () => void;
};

// Why Apply stopped, in the row's words.
export function needsYouReason(a: ApplicationListItem): string {
  switch (a.handoff) {
    case 'login':
      return 'Needs you to sign in';
    case 'unsupported':
      return 'Form not supported';
    case 'unclear':
      return 'Not sure it went through';
    case 'newQuestions':
      return `New questions (${a.unansweredDrafts})`;
    case null:
      return a.unansweredDrafts > 0 ? `New questions (${a.unansweredDrafts})` : 'Ready for review';
  }
}

export function NeedsYouRow({ application: a, selected, busy, onSelect, onResume, onDismiss }: Props) {
  return (
    // Only the text selects: on web a button can't contain the Resume and Dismiss buttons.
    <View style={[styles.row, selected && styles.selected]}>
      <Pressable
        onPress={onSelect}
        accessibilityRole="button"
        accessibilityLabel={`${a.companyName} · ${a.title}`}
        accessibilityState={{ selected }}
        style={styles.text}
      >
        <Text style={styles.title}>
          {a.companyName} · {a.title}
        </Text>
        <Text style={styles.reason}>
          {needsYouReason(a)} · Mode {a.mode}
        </Text>
      </Pressable>
      <View style={styles.buttons}>
        <Button label="Resume" variant="primary" onPress={onResume} disabled={busy} accessibilityLabel={`Resume ${a.companyName}`} />
        <Button label="Dismiss" onPress={onDismiss} disabled={busy} accessibilityLabel={`Dismiss ${a.companyName}`} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    flexWrap: 'wrap',
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.border,
    borderRadius: 14,
    padding: 16,
    backgroundColor: '#fff9db',
  },
  selected: { borderStyle: 'solid', backgroundColor: colors.attention },
  text: { gap: 6, flex: 1 },
  title: { fontSize: 17, color: colors.text },
  reason: { color: colors.text },
  buttons: { flexDirection: 'row', gap: 10 },
});
