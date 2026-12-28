import type { BankAnswer } from '@callback/shared';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useDeleteAnswer, useUpdateAnswer } from '../api/answers';
import { formatDay } from '../format';
import { colors } from '../theme';
import { AnswerEditor } from './AnswerEditor';
import { Button } from './Button';

type Props = { answer: BankAnswer; open: boolean; onOpen: () => void; onClose: () => void };

export function AnswerRow({ answer: a, open, onOpen, onClose }: Props) {
  const update = useUpdateAnswer();
  const remove = useDeleteAnswer();
  const approve = useUpdateAnswer();
  const meta = (
    <View style={styles.meta}>
      {!a.approved && (
        <>
          <Text style={styles.tag}>Not approved</Text>
          <Button label="Approve" onPress={() => approve.mutate({ id: a.id, approved: true })} disabled={approve.isPending} accessibilityLabel={`Approve “${a.question}”`} />
        </>
      )}
      <Text style={styles.muted}>added {formatDay(a.createdAt)}</Text>
    </View>
  );

  if (open) {
    return (
      <View style={[styles.row, styles.open]} accessibilityLabel={`Editing “${a.question}”`}>
        <View style={styles.header}>
          <Text style={styles.question}>{a.question}</Text>
          {meta}
        </View>
        <AnswerEditor
          initial={a}
          saving={update.isPending || remove.isPending}
          error={update.error ?? remove.error}
          onSave={(value) => update.mutate({ id: a.id, ...value }, { onSuccess: onClose })}
          onDelete={() => remove.mutate(a.id, { onSuccess: onClose })}
          onCancel={onClose}
        />
      </View>
    );
  }
  return (
    // Only the text opens the editor: on web a button can't contain the Approve button.
    <View style={styles.row}>
      <View style={styles.header}>
        <Pressable onPress={onOpen} accessibilityRole="button" accessibilityLabel={`Edit “${a.question}”`} style={styles.text}>
          <Text style={styles.question}>{a.question}</Text>
          <Text style={styles.muted} numberOfLines={1}>{a.answer}</Text>
        </Pressable>
        {meta}
      </View>
      {approve.error && <Text style={styles.error}>Couldn’t approve: {approve.error.message}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { borderWidth: 1, borderColor: colors.border, borderRadius: 14, paddingVertical: 14, paddingHorizontal: 18, gap: 12, backgroundColor: '#fff' },
  open: { backgroundColor: colors.selected },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap' },
  text: { flex: 1, minWidth: 240, gap: 6 },
  question: { fontSize: 16, color: colors.text },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  tag: { backgroundColor: colors.attention, borderRadius: 6, paddingHorizontal: 8, paddingVertical: 2, fontSize: 13, overflow: 'hidden' },
  muted: { color: colors.muted },
  error: { color: '#c92a2a' },
});
