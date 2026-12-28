import type { UserSkill } from '@callback/shared';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { usePutSkill, useRemoveSkill, useSkills } from '../api/profile';
import { useNamedSearch } from '../api/searchProfiles';
import { colors } from '../theme';
import { SearchDropdown } from './SearchDropdown';

// A typed name that isn't a known skill becomes a "new skill" choice; its id is never sent.
const newSkillId = -1;
const yearsLabel = (s: UserSkill) => (s.years === null ? s.name : `${s.name} · ${s.years}y`);

// Each change saves straight away: adding, editing years (re-posting the skill) and removing.
export function SkillsSection() {
  const skills = useSkills().data ?? [];
  const put = usePutSkill();
  const remove = useRemoveSkill();
  const [q, setQ] = useState('');
  const found = (useNamedSearch('skills', q).data ?? []).filter((f) => !skills.some((s) => s.skillId === f.id));
  const typed = q.trim();
  const exact = found.some((f) => f.name.toLowerCase() === typed.toLowerCase()) || skills.some((s) => s.name.toLowerCase() === typed.toLowerCase());
  const choices = exact || typed === '' ? found : [...found, { id: newSkillId, name: typed }];
  const error = put.error ?? remove.error;

  return (
    <View style={styles.wrap}>
      <View style={styles.chips}>
        {skills.map((s) => (
          <SkillChip
            key={s.skillId}
            skill={s}
            onYears={(years) => put.mutate({ skillId: s.skillId, years })}
            onRemove={() => remove.mutate(s.skillId)}
          />
        ))}
        <SearchDropdown
          label="Add skill"
          placeholder="🔍 add skill"
          q={q}
          onChangeQ={setQ}
          results={choices}
          itemLabel={(c) => (c.id === newSkillId ? `new skill “${c.name}”` : c.name)}
          onPick={(c) => put.mutate(c.id === newSkillId ? { name: c.name, years: null } : { skillId: c.id, years: null })}
        />
      </View>
      <Text style={styles.muted}>Tap a skill to set its years.</Text>
      {error && <Text style={styles.error}>Couldn’t save that skill: {error.message}</Text>}
    </View>
  );
}

function SkillChip({ skill, onYears, onRemove }: { skill: UserSkill; onYears: (years: number | null) => void; onRemove: () => void }) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(skill.years === null ? '' : String(skill.years));
  const commit = () => {
    setEditing(false);
    const years = text.trim() === '' ? null : Number(text);
    if (years !== skill.years && (years === null || (Number.isInteger(years) && years >= 0 && years <= 60))) onYears(years);
  };
  return (
    <View style={styles.chip}>
      {editing ? (
        <>
          <Text>{skill.name} ·</Text>
          <TextInput
            value={text}
            onChangeText={setText}
            onSubmitEditing={commit}
            onBlur={commit}
            autoFocus
            keyboardType="number-pad"
            accessibilityLabel={`Years of ${skill.name}`}
            style={styles.years}
          />
          <Text>y</Text>
        </>
      ) : (
        <Pressable onPress={() => setEditing(true)} accessibilityRole="button" accessibilityLabel={`Edit years of ${skill.name}`}>
          <Text>{yearsLabel(skill)}</Text>
        </Pressable>
      )}
      <Pressable onPress={onRemove} accessibilityRole="button" accessibilityLabel={`Remove ${skill.name}`} hitSlop={8}>
        <Text style={styles.x}>×</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 8, zIndex: 10 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1, borderColor: colors.border, borderRadius: 18, paddingHorizontal: 14, paddingVertical: 6, backgroundColor: colors.surface },
  years: { width: 36, borderBottomWidth: 1, borderColor: colors.border, fontSize: 15, textAlign: 'center' },
  x: { fontSize: 16, color: colors.muted },
  muted: { color: colors.muted, fontSize: 13 },
  error: { color: '#c92a2a' },
});
