import { createAnswerSchema } from '@callback/shared';
import { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { colors } from '../theme';
import { Button } from './Button';

type Props = {
  initial: { question: string; answer: string };
  saving: boolean;
  error: Error | null;
  onSave: (value: { question: string; answer: string }) => void;
  onCancel: () => void;
  onDelete?: () => void;
};

// Shared by "+ New answer" and editing a row in place.
export function AnswerEditor({ initial, saving, error, onSave, onCancel, onDelete }: Props) {
  const [question, setQuestion] = useState(initial.question);
  const [answer, setAnswer] = useState(initial.answer);
  const value = createAnswerSchema.safeParse({ question, answer });
  return (
    <View style={styles.editor}>
      <TextInput value={question} onChangeText={setQuestion} placeholder="Question" accessibilityLabel="Question" style={styles.input} />
      <TextInput
        value={answer}
        onChangeText={setAnswer}
        placeholder="Your answer"
        accessibilityLabel="Answer"
        multiline
        style={[styles.input, styles.answer]}
      />
      {error && <Text style={styles.error}>Couldn’t save: {error.message}</Text>}
      <View style={styles.buttons}>
        <Button label="Cancel" onPress={onCancel} />
        {onDelete && <Button label="Delete" onPress={onDelete} disabled={saving} />}
        <Button
          label={saving ? 'Saving…' : 'Save'}
          variant="primary"
          disabled={!value.success || saving}
          onPress={() => value.success && onSave(value.data)}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  editor: { gap: 10 },
  input: { borderWidth: 1, borderColor: colors.border, borderRadius: 10, padding: 10, fontSize: 15, backgroundColor: '#fff' },
  answer: { minHeight: 100, textAlignVertical: 'top' },
  error: { color: '#c92a2a' },
  buttons: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10 },
});
