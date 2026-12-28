import { useState } from 'react';
import { FlatList, StyleSheet, Text, TextInput, View } from 'react-native';
import { useAnswers, useCreateAnswer } from '../api/answers';
import { AnswerEditor } from '../components/AnswerEditor';
import { AnswerRow } from '../components/AnswerRow';
import { Button } from '../components/Button';
import { colors } from '../theme';

const blank = { question: '', answer: '' };

export default function AnswersScreen() {
  const [q, setQ] = useState('');
  const list = useAnswers(q);
  const items = list.data?.pages.flatMap((page) => page.items) ?? [];
  const create = useCreateAnswer();
  const [adding, setAdding] = useState(false);
  // One row open at a time, as in the wireframe.
  const [openId, setOpenId] = useState<number>();

  return (
    <View style={styles.screen}>
      <View style={styles.toolbar}>
        <TextInput
          value={q}
          onChangeText={setQ}
          placeholder="🔍 Search questions or answers"
          placeholderTextColor={colors.muted}
          accessibilityLabel="Search questions or answers"
          style={styles.search}
        />
        <Button label="+ New answer" variant="primary" onPress={() => setAdding(true)} disabled={adding} />
      </View>
      {adding && (
        <View style={styles.newAnswer} accessibilityLabel="New answer">
          <AnswerEditor
            initial={blank}
            saving={create.isPending}
            error={create.error}
            onSave={(value) => create.mutate(value, { onSuccess: () => setAdding(false) })}
            onCancel={() => {
              create.reset();
              setAdding(false);
            }}
          />
        </View>
      )}
      {list.error && <Text style={styles.error}>Couldn’t load your answers: {list.error.message}</Text>}
      <FlatList
        accessibilityLabel="Saved answers"
        data={items}
        keyExtractor={(a) => String(a.id)}
        contentContainerStyle={styles.list}
        renderItem={({ item }) => (
          <AnswerRow answer={item} open={item.id === openId} onOpen={() => setOpenId(item.id)} onClose={() => setOpenId(undefined)} />
        )}
        onEndReached={() => {
          if (list.hasNextPage && !list.isFetchingNextPage) list.fetchNextPage();
        }}
        onEndReachedThreshold={0.5}
        ListEmptyComponent={
          list.data ? <Text style={styles.muted}>{q.trim() ? 'No matches.' : 'No saved answers yet.'}</Text> : undefined
        }
        ListFooterComponent={<Text style={styles.muted}>Answers you save while applying land here automatically.</Text>}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, padding: 24, gap: 16, maxWidth: 1100, width: '100%', alignSelf: 'center' },
  toolbar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' },
  search: { flex: 1, maxWidth: 420, minWidth: 220, borderWidth: 1, borderColor: colors.border, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 9, fontSize: 15 },
  newAnswer: { borderWidth: 1, borderColor: colors.border, borderRadius: 14, padding: 18, backgroundColor: colors.selected },
  list: { gap: 10 },
  muted: { color: colors.muted },
  error: { color: '#c92a2a' },
});
