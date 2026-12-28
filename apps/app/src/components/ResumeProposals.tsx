import type { ResumeParseResult } from '@callback/shared';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { education, usePutSkill, useSkills, workHistory } from '../api/profile';
import { colors } from '../theme';
import { Button } from './Button';
import { Checkbox } from './Checkbox';

type Props = { proposals: ResumeParseResult; source: 'resume' | 'LinkedIn'; onDone: () => void };

// What the resume or LinkedIn export suggests for the lists; nothing is added until "Add selected".
export function ResumeProposals({ proposals, source, onDone }: Props) {
  const title = source === 'resume' ? 'From your resume' : 'From LinkedIn';
  const owned = new Set((useSkills().data ?? []).map((s) => s.name.toLowerCase()));
  const jobs = workHistory.useList().data ?? [];
  const schools = new Set((education.useList().data ?? []).map((e) => e.school.toLowerCase()));
  const items = [
    ...proposals.skills
      .filter((s) => !owned.has(s.name.toLowerCase()))
      .map((s) => ({ key: `skill:${s.name}`, label: s.years === null ? `Skill: ${s.name}` : `Skill: ${s.name} · ${s.years}y`, add: { kind: 'skill' as const, value: s } })),
    ...proposals.workHistory
      .filter((w) => !jobs.some((j) => j.company === w.company && j.title === w.title))
      .map((w) => ({ key: `job:${w.company}:${w.title}`, label: `Experience: ${w.company} · ${w.title}`, add: { kind: 'job' as const, value: w } })),
    // Everything already on the profile is left out, so retrying after a partial failure adds nothing twice.
    ...proposals.education.filter((e) => !schools.has(e.school.toLowerCase())).map((e) => ({ key: `school:${e.school}`, label: `Education: ${e.school}`, add: { kind: 'school' as const, value: e } })),
  ];
  const [chosen, setChosen] = useState(() => new Set(items.map((i) => i.key)));
  const putSkill = usePutSkill();
  const saveJob = workHistory.useSave();
  const saveSchool = education.useSave();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const addSelected = async () => {
    setBusy(true);
    setError(null);
    try {
      for (const { key, add } of items) {
        if (!chosen.has(key)) continue;
        if (add.kind === 'skill') await putSkill.mutateAsync({ name: add.value.name, years: add.value.years });
        if (add.kind === 'job') await saveJob.mutateAsync({ fields: add.value });
        if (add.kind === 'school') await saveSchool.mutateAsync({ fields: add.value });
      }
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  const toggle = (key: string) =>
    setChosen((c) => {
      const next = new Set(c);
      if (!next.delete(key)) next.add(key);
      return next;
    });

  return (
    <View style={styles.panel} accessibilityLabel={title}>
      <Text style={styles.title}>{title}</Text>
      <Text style={styles.muted}>Blank Basics were filled in above; check them, then Save. Pick what to add below.</Text>
      {proposals.truncated && <Text style={styles.muted}>The resume was long, so the end wasn’t read.</Text>}
      {proposals.dropped > 0 && (
        <Text style={styles.muted}>{proposals.dropped} {proposals.dropped === 1 ? 'entry was' : 'entries were'} unclear and left out.</Text>
      )}
      {items.length === 0 && <Text style={styles.muted}>Nothing new to add.</Text>}
      {items.map((i) => <Checkbox key={i.key} label={i.label} checked={chosen.has(i.key)} onToggle={() => toggle(i.key)} />)}
      <View style={styles.buttons}>
        {items.length > 0 && (
          <Button label={busy ? 'Adding…' : 'Add selected'} variant="primary" disabled={busy || chosen.size === 0} onPress={addSelected} />
        )}
        <Button label="Dismiss" onPress={onDone} disabled={busy} />
      </View>
      {error && <Text style={styles.error}>Some weren’t added: {error}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { gap: 10, borderWidth: 1, borderColor: colors.border, borderRadius: 12, padding: 16, backgroundColor: colors.surface, maxWidth: 720 },
  title: { fontSize: 17, color: colors.text },
  buttons: { flexDirection: 'row', gap: 10 },
  muted: { color: colors.muted },
  error: { color: '#c92a2a' },
});
