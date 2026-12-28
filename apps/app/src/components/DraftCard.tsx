import type { ApplicationDraft } from '@callback/shared';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { draftTag, type DraftValue, type TagTone } from '../review';
import { colors } from '../theme';

type Props = {
  number: number;
  draft: ApplicationDraft;
  value: DraftValue;
  onChangeAnswer: (answer: string) => void;
  onToggleSave: () => void;
};

const toneColors: Record<TagTone, string> = {
  saved: colors.primary,
  drafted: colors.selected,
  notSaved: colors.surface,
  needsYou: colors.attention,
};

export function DraftCard({ number, draft, value, onChangeAnswer, onToggleSave }: Props) {
  const tag = draftTag(draft, value);
  return (
    <View style={styles.card}>
      <View style={styles.header}>
        <Text style={styles.question}>
          {number}. {draft.question}
          {draft.required && <Text style={styles.required} accessibilityLabel="Required"> · Required</Text>}
        </Text>
        <Pressable
          onPress={tag.toggles ? onToggleSave : undefined}
          disabled={!tag.toggles}
          accessibilityRole={tag.toggles ? 'switch' : 'text'}
          accessibilityState={tag.toggles ? { checked: value.saveToBank } : undefined}
          accessibilityLabel={`${tag.label}${tag.toggles ? ', save to answer bank' : ''}`}
          style={[styles.tag, { backgroundColor: toneColors[tag.tone] }]}
        >
          <Text style={styles.tagText}>{tag.toggles ? `${tag.label}  ⇄` : tag.label}</Text>
        </Pressable>
      </View>
      <TextInput
        value={value.answer}
        onChangeText={onChangeAnswer}
        placeholder="Type your answer…"
        placeholderTextColor={colors.muted}
        accessibilityLabel={`Answer to: ${draft.question}`}
        multiline
        style={styles.input}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  card: { gap: 8 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  question: { fontSize: 16, color: colors.text, flexShrink: 1 },
  required: { fontSize: 13, color: colors.muted },
  tag: { borderWidth: 1, borderColor: colors.border, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 4 },
  tagText: { fontSize: 13, color: colors.text },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    padding: 12,
    minHeight: 48,
    fontSize: 15,
    color: colors.text,
  },
});
