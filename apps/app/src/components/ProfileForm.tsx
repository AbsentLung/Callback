import type { SearchProfileView } from '@callback/shared';
import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSaveSearchProfile } from '../api/searchProfiles';
import { draftProblem, parseMoney, toPutBody, useProfileDraft, type Flag } from '../profileDraft';
import { colors } from '../theme';
import { Button } from './Button';
import { Checkbox } from './Checkbox';
import { Chip } from './Chip';
import { DealbreakersPanel } from './DealbreakersPanel';
import { LocationPicker, placeLabel } from './LocationPicker';
import { TextAdder } from './TextAdder';

const setups: [Flag, string][] = [['remoteOk', 'Remote'], ['hybridOk', 'Hybrid'], ['onsiteOk', 'Onsite']];
const jobTypes: [Flag, string][] = [['fullTimeOk', 'Full-time'], ['partTimeOk', 'Part-time'], ['contractOk', 'Contract'], ['internOk', 'Internship']];
const money = (n: number | null) => (n === null ? '' : `$${n.toLocaleString('en-US')}`);

export function ProfileForm({ view }: { view: SearchProfileView }) {
  const p = useProfileDraft(view);
  const { draft } = p;
  const save = useSaveSearchProfile(view.id);
  const problem = draftProblem(draft);

  return (
    <ScrollView style={styles.pane} contentContainerStyle={styles.content} accessibilityLabel="Profile editor">
      <Field label="Name">
        <TextInput value={draft.name} onChangeText={(name) => p.set({ name })} accessibilityLabel="Name" style={[styles.input, styles.name]} />
      </Field>

      <Field label="Job titles">
        <View style={styles.chips}>
          {draft.jobTitles.map((t) => (
            <Chip key={t} label={t} onRemove={() => p.removeTitle(t)} />
          ))}
          <TextAdder label="Add job title" onAdd={p.addTitle} />
        </View>
      </Field>

      <Field label="Locations" raised>
        <View style={styles.chips}>
          {draft.locations.map((l) => (
            <Chip key={l.id} label={placeLabel(l)} onRemove={() => p.removeLocation(l.id)} />
          ))}
          <LocationPicker chosen={draft.locations} onPick={p.addLocation} />
        </View>
      </Field>

      <Field label="Work setup">
        <View style={styles.checks}>
          {setups.map(([flag, label]) => (
            <Checkbox key={flag} label={label} checked={draft[flag]} onToggle={() => p.toggle(flag)} />
          ))}
        </View>
      </Field>

      <Field label="Job type">
        <View style={styles.checks}>
          {jobTypes.map(([flag, label]) => (
            <Checkbox key={flag} label={label} checked={draft[flag]} onToggle={() => p.toggle(flag)} />
          ))}
        </View>
      </Field>

      <Field label="Salary (annual)">
        <View style={styles.checks}>
          <TextInput
            value={money(draft.salaryFloor)}
            onChangeText={(t) => p.set({ salaryFloor: parseMoney(t) ?? 0 })}
            placeholder="Floor"
            placeholderTextColor={colors.muted}
            accessibilityLabel="Salary floor"
            inputMode="numeric"
            style={styles.input}
          />
          <TextInput
            value={money(draft.salaryCeiling)}
            onChangeText={(t) => p.set({ salaryCeiling: parseMoney(t) })}
            placeholder="Ceiling (optional)"
            placeholderTextColor={colors.muted}
            accessibilityLabel="Salary ceiling"
            inputMode="numeric"
            style={styles.input}
          />
        </View>
      </Field>

      <DealbreakersPanel
        profileId={view.id}
        exclusions={draft.exclusions}
        onAdd={p.addExclusion}
        onRemove={p.removeExclusion}
        onAddKeyword={p.addKeyword}
        onRemoveKeyword={p.removeKeyword}
        onInterpret={p.mergeExclusions}
      />

      <View style={styles.footer}>
        {problem && <Text style={styles.error}>{problem}</Text>}
        {save.error && <Text style={styles.error}>{save.error.message}</Text>}
        {save.isSuccess && <Text style={styles.muted}>Saved. Matches will be re-ranked.</Text>}
        <Button
          label={save.isPending ? 'Saving…' : 'Save'}
          variant="primary"
          onPress={() => save.mutate(toPutBody(draft))}
          disabled={!!problem || save.isPending}
        />
      </View>
    </ScrollView>
  );
}

function Field({ label, children, raised }: { label: string; children: ReactNode; raised?: boolean }) {
  // raised keeps the place results above the fields below it.
  return (
    <View style={[styles.field, raised && styles.raised]}>
      <Text style={styles.label}>{label}</Text>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  pane: { flex: 1 },
  content: { gap: 24, paddingBottom: 24 },
  field: { gap: 10 },
  raised: { zIndex: 10 },
  label: { fontSize: 17, color: colors.text },
  input: { borderWidth: 1, borderColor: colors.border, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8, minWidth: 220, fontSize: 15 },
  name: { maxWidth: 420 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10 },
  checks: { flexDirection: 'row', flexWrap: 'wrap', gap: 32 },
  footer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 16 },
  muted: { color: colors.muted },
  error: { color: '#c92a2a' },
});
