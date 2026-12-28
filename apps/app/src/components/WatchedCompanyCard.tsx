import { boardSourceNames, type WatchedCompany } from '@callback/shared';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { usePicklist } from '../api/searchProfiles';
import { useAddBoard, useRemoveBoard, useUnwatch } from '../api/watchedCompanies';
import { colors } from '../theme';
import { Button } from './Button';
import { Chip } from './Chip';

const boardSources = boardSourceNames as readonly string[];

export function WatchedCompanyCard({ company }: { company: WatchedCompany }) {
  const unwatch = useUnwatch();
  const remove = useRemoveBoard(company.id);
  const error = unwatch.error ?? remove.error;
  return (
    <View style={styles.card} accessibilityLabel={company.name}>
      <View style={styles.header}>
        <Text style={styles.name}>{company.name}</Text>
        <Button label="Stop watching" accessibilityLabel={`Stop watching ${company.name}`} onPress={() => unwatch.mutate(company.id)} />
      </View>
      {company.boards.length === 0 && (
        <Text style={styles.warning}>No board yet, so Callback can’t check {company.name}’s openings.</Text>
      )}
      <View style={styles.boards}>
        {company.boards.map((b) => (
          <Chip
            key={`${b.sourceId}/${b.boardToken}`}
            label={`${b.sourceName} · ${b.boardToken}`}
            onRemove={() => remove.mutate({ sourceId: b.sourceId, boardToken: b.boardToken })}
          />
        ))}
      </View>
      <BoardForm companyId={company.id} companyName={company.name} />
      {error && <Text style={styles.error}>{error.message}</Text>}
    </View>
  );
}

// Pick the ATS, type the company's slug on it (e.g. Greenhouse "gitlab"), add.
function BoardForm({ companyId, companyName }: { companyId: number; companyName: string }) {
  const sources = (usePicklist('sources').data ?? []).filter((s) => boardSources.includes(s.name));
  const add = useAddBoard(companyId);
  const [sourceId, setSourceId] = useState<number | null>(null);
  const [token, setToken] = useState('');
  const chosen = sourceId ?? sources[0]?.id ?? null;
  const submit = () => {
    if (chosen === null || !token.trim()) return;
    add.mutate({ sourceId: chosen, boardToken: token.trim() }, { onSuccess: () => setToken('') });
  };
  return (
    <View style={styles.form}>
      {sources.map((s) => (
        <Pressable
          key={s.id}
          onPress={() => setSourceId(s.id)}
          accessibilityRole="radio"
          accessibilityState={{ checked: s.id === chosen }}
          accessibilityLabel={`${s.name} board for ${companyName}`}
          style={[styles.source, s.id === chosen && styles.sourceOn]}
        >
          <Text>{s.name}</Text>
        </Pressable>
      ))}
      <TextInput
        value={token}
        onChangeText={setToken}
        onSubmitEditing={submit}
        placeholder="board name, e.g. gitlab"
        placeholderTextColor={colors.muted}
        accessibilityLabel={`Board name for ${companyName}`}
        autoCapitalize="none"
        style={styles.input}
      />
      <Button label="Add board" accessibilityLabel={`Add board for ${companyName}`} disabled={!token.trim() || add.isPending} onPress={submit} />
      {add.error && <Text style={styles.error}>Couldn’t add that board: {add.error.message}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderColor: colors.border, borderRadius: 12, padding: 16, gap: 10 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  name: { fontSize: 17, color: colors.text },
  warning: { color: colors.muted, fontStyle: 'italic' },
  boards: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  form: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  source: { borderWidth: 1, borderColor: colors.border, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6 },
  sourceOn: { backgroundColor: colors.selected },
  input: { borderWidth: 1, borderColor: colors.border, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 6, minWidth: 200, fontSize: 15 },
  error: { color: '#c92a2a', width: '100%' },
});
