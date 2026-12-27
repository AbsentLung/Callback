import type { NamedExclusions } from '@callback/shared';
import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useNamedSearch, useParseExclusions, usePicklist, type Named } from '../api/searchProfiles';
import type { ExclusionKind } from '../profileDraft';
import { colors } from '../theme';
import { Button } from './Button';
import { Chip } from './Chip';
import { Menu } from './Menu';
import { SearchDropdown } from './SearchDropdown';
import { TextAdder } from './TextAdder';

type Props = {
  profileId: number;
  exclusions: NamedExclusions;
  onAdd: (kind: ExclusionKind, item: Named) => void;
  onRemove: (kind: ExclusionKind, id: number) => void;
  onAddKeyword: (word: string) => void;
  onRemoveKeyword: (word: string) => void;
  onInterpret: (proposed: NamedExclusions) => void;
};

export function DealbreakersPanel(props: Props) {
  const { exclusions: e } = props;
  const [open, setOpen] = useState(true);
  const [text, setText] = useState('');
  const parse = useParseExclusions(props.profileId);
  const chips = (kind: ExclusionKind) =>
    e[kind].map((item) => <Chip key={item.id} label={item.name} onRemove={() => props.onRemove(kind, item.id)} />);

  return (
    <View style={styles.panel}>
      <Pressable onPress={() => setOpen((o) => !o)} accessibilityRole="button" accessibilityState={{ expanded: open }}>
        <Text style={styles.title}>Dealbreakers {open ? '▾' : '▸'}</Text>
      </Pressable>
      {open && (
        <>
          <View style={styles.describe}>
            <TextInput
              value={text}
              onChangeText={setText}
              multiline
              placeholder="e.g. no crypto or gambling, nothing over 1,000 people, skip Meta"
              placeholderTextColor={colors.muted}
              accessibilityLabel="Describe your dealbreakers"
              style={styles.textarea}
            />
            <Button
              label={parse.isPending ? 'Interpreting…' : 'Interpret'}
              variant="primary"
              disabled={!text.trim() || parse.isPending}
              onPress={() => parse.mutate(text, { onSuccess: props.onInterpret })}
            />
          </View>
          {parse.error && <Text style={styles.error}>Couldn’t interpret that: {parse.error.message}</Text>}

          <Row label="Markets">
            {chips('markets')}
            <Pick kind="markets" label="Markets" chosen={e.markets} onPick={props.onAdd} />
          </Row>
          <Row label="Company sizes">
            {chips('companySizes')}
            <Pick kind="companySizes" label="Company sizes" chosen={e.companySizes} onPick={props.onAdd} />
          </Row>
          <Row label="Companies" raised={2}>
            {chips('companies')}
            <Search kind="companies" label="Search companies" chosen={e.companies} onPick={props.onAdd} />
          </Row>
          <Row label="Skills" raised={1}>
            {chips('skills')}
            <Search kind="skills" label="Search skills" chosen={e.skills} onPick={props.onAdd} />
          </Row>
          <Row label="Keywords">
            {e.keywords.map((k) => (
              <Chip key={k} label={k} onRemove={() => props.onRemoveKeyword(k)} />
            ))}
            <TextAdder label="Add keyword" onAdd={props.onAddKeyword} />
          </Row>
          <Row label="Sources">
            {chips('sources')}
            <Pick kind="sources" label="Sources" chosen={e.sources} onPick={props.onAdd} opensUp />
          </Row>
          <Text style={styles.hint}>
            Add chips yourself from each list, or describe them above and click Interpret to fill them in. Remove any chip
            before saving. All sources are on unless excluded.
          </Text>
        </>
      )}
    </View>
  );
}

type PickProps = {
  kind: 'markets' | 'companySizes' | 'sources';
  label: string;
  chosen: Named[];
  onPick: (kind: ExclusionKind, item: Named) => void;
  opensUp?: boolean;
};

function Pick({ kind, label, chosen, onPick, opensUp }: PickProps) {
  const options = (usePicklist(kind).data ?? []).filter((o) => !chosen.some((c) => c.id === o.id));
  return (
    <Menu
      opensUp={opensUp}
      items={options.map((o) => ({ key: String(o.id), label: o.name }))}
      onSelect={(key) => {
        const item = options.find((o) => String(o.id) === key);
        if (item) onPick(kind, item);
      }}
      trigger={(openMenu) => <Button label="▾ pick" onPress={openMenu} accessibilityLabel={`Pick ${label}`} disabled={options.length === 0} />}
    />
  );
}

type SearchProps = { kind: 'companies' | 'skills'; label: string; chosen: Named[]; onPick: (kind: ExclusionKind, item: Named) => void };

function Search({ kind, label, chosen, onPick }: SearchProps) {
  const [q, setQ] = useState('');
  const results = (useNamedSearch(kind, q).data ?? []).filter((o) => !chosen.some((c) => c.id === o.id));
  return (
    <SearchDropdown
      label={label}
      placeholder="🔍 search"
      q={q}
      onChangeQ={setQ}
      results={results}
      itemLabel={(item) => item.name}
      onPick={(item) => onPick(kind, { id: item.id, name: item.name })}
    />
  );
}

// raised stacks rows with search results above the rows below them.
function Row({ label, children, raised }: { label: string; children: ReactNode; raised?: number }) {
  return (
    <View style={[styles.row, raised !== undefined && { zIndex: raised }]}>
      <Text style={styles.rowLabel}>{label}</Text>
      <View style={styles.chips}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { backgroundColor: '#fff9db', borderWidth: 1, borderColor: colors.border, borderRadius: 20, padding: 20, gap: 16 },
  title: { fontSize: 17, color: colors.text },
  describe: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  textarea: { flex: 1, minHeight: 64, borderWidth: 1, borderColor: colors.border, borderRadius: 12, padding: 12, fontSize: 15, backgroundColor: '#fff' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  rowLabel: { width: 130, color: colors.muted },
  chips: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10 },
  hint: { color: colors.muted, fontSize: 13 },
  error: { color: '#c92a2a' },
});
