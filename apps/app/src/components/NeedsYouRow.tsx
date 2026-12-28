import type { ApplicationListItem } from '@callback/shared';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors } from '../theme';
import { Button } from './Button';

// resolve: an unclear submit to settle; review: open the drafts; retry: run Apply again; open: watch it run.
export type NeedsYouAction = 'resolve' | 'review' | 'retry' | 'open';

type Props = {
  application: ApplicationListItem;
  selected: boolean;
  busy: boolean;
  onSelect: () => void;
  onAction: (action: NeedsYouAction) => void;
  onDismiss: () => void;
  onResolve: (submitted: boolean) => void;
};

// What the row says and what its main button does, checked in this order.
export function needsYou(a: ApplicationListItem): { reason: string; action: NeedsYouAction } {
  switch (a.handoff) {
    case 'unclear':
      return { reason: 'Not sure this went through. Check your email or the company’s site.', action: 'resolve' };
    case 'newQuestions':
      return { reason: `New questions (${a.unansweredDrafts})`, action: 'review' };
    case 'login':
      return { reason: 'Needs you to sign in', action: 'retry' };
    case 'unsupported':
      return { reason: 'Form not supported', action: 'retry' };
    case null:
      break;
  }
  if (a.status === 'running') return { reason: 'In progress', action: 'open' };
  if (a.status === 'stopped') return { reason: a.error ?? 'Stopped before submitting', action: 'retry' };
  // waitingForReview, or no status yet from an older Core.
  return { reason: a.unansweredDrafts > 0 ? `New questions (${a.unansweredDrafts})` : 'Ready for review', action: 'review' };
}

export function NeedsYouRow({ application: a, selected, busy, onSelect, onAction, onDismiss, onResolve }: Props) {
  const { reason, action } = needsYou(a);
  return (
    // Only the text selects: on web a button can't contain the row's other buttons.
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
          {reason} · Mode {a.mode}
        </Text>
      </Pressable>
      {/* Resuming or dismissing before it's settled could apply twice or lose a real application. */}
      {action === 'resolve' ? (
        <View style={styles.buttons}>
          <Button label="It went through" variant="primary" onPress={() => onResolve(true)} disabled={busy} accessibilityLabel={`${a.companyName}: it went through`} />
          <Button label="It didn’t" onPress={() => onResolve(false)} disabled={busy} accessibilityLabel={`${a.companyName}: it didn’t go through`} />
        </View>
      ) : (
        <View style={styles.buttons}>
          {action === 'open' ? (
            <Button label="Open" variant="primary" onPress={() => onAction(action)} disabled={busy} accessibilityLabel={`Open ${a.companyName}`} />
          ) : (
            <Button label="Resume" variant="primary" onPress={() => onAction(action)} disabled={busy} accessibilityLabel={`Resume ${a.companyName}`} />
          )}
          <Button label="Dismiss" onPress={onDismiss} disabled={busy} accessibilityLabel={`Dismiss ${a.companyName}`} />
        </View>
      )}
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
