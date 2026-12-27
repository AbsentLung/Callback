import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput } from 'react-native';
import { colors } from '../theme';

// "+ add" that turns into a field; Enter adds the text and keeps the field open for the next one.
export function TextAdder({ label, onAdd }: { label: string; onAdd: (text: string) => void }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  if (!open) {
    return (
      <Pressable onPress={() => setOpen(true)} accessibilityRole="button" accessibilityLabel={label}>
        <Text style={styles.link}>+ add</Text>
      </Pressable>
    );
  }
  const submit = () => {
    onAdd(text);
    setText('');
  };
  return (
    <TextInput
      autoFocus
      value={text}
      onChangeText={setText}
      onSubmitEditing={submit}
      onBlur={() => {
        if (text.trim()) submit();
        setOpen(false);
      }}
      submitBehavior="submit"
      accessibilityLabel={label}
      placeholder="Type and press Enter"
      placeholderTextColor={colors.muted}
      style={styles.input}
    />
  );
}

const styles = StyleSheet.create({
  link: { color: colors.link, fontSize: 15, paddingVertical: 6 },
  input: { borderWidth: 1, borderColor: colors.border, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 6, minWidth: 220, fontSize: 15 },
});
