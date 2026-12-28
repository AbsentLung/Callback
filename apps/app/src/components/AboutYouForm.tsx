import {
  disabilityStatuses, genders, type MeView, races, type ResumeParseResult, type UserQuestions, veteranStatuses,
} from '@callback/shared';
import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { type AboutYouDraft, toSaveBodies, useAboutYouDraft } from '../aboutYouDraft';
import { SaveError, useParseResume, useSaveProfile } from '../api/profile';
import { colors } from '../theme';
import { Button } from './Button';
import { Chip } from './Chip';
import { Choice, yesNo } from './Choice';
import { LocationPicker, placeLabel } from './LocationPicker';
import { LinkedinImportButton } from './LinkedinImportButton';
import { ResumeProposals } from './ResumeProposals';
import { ResumeRow } from './ResumeRow';

export type SectionName = 'Basics' | 'Resume' | 'Questions' | 'Skills' | 'Experience' | 'Education';
type Props = {
  me: MeView;
  questions: UserQuestions;
  onSectionLayout?: (name: SectionName, y: number) => void;
  // First-launch setup shows one section at a time and moves on once Save succeeds.
  only?: 'Basics' | 'Resume';
  saveLabel?: string;
  onSaved?: () => void;
};

const options = <T extends string>(values: readonly T[], labels: Record<T, string>) =>
  values.map((value) => ({ value, label: labels[value] }));
const genderOptions = options(genders, { male: 'Male', female: 'Female', nonBinary: 'Non-binary', declined: 'Decline to say' });
const raceOptions = options(races, {
  hispanicOrLatino: 'Hispanic or Latino', white: 'White', blackOrAfricanAmerican: 'Black or African American', asian: 'Asian',
  nativeHawaiianOrPacificIslander: 'Native Hawaiian or Pacific Islander', americanIndianOrAlaskaNative: 'American Indian or Alaska Native',
  twoOrMore: 'Two or more', declined: 'Decline to say',
});
const veteranOptions = options(veteranStatuses, { protectedVeteran: 'Protected veteran', notVeteran: 'Not a veteran', declined: 'Decline to say' });
const disabilityOptions = options(disabilityStatuses, { yes: 'Yes', no: 'No', declined: 'Decline to say' });

// A failed Questions save still leaves Basics saved, so say exactly what didn't save.
function saveMessage(error: Error): string {
  if (!(error instanceof SaveError)) return `Couldn’t save: ${error.message}`;
  return error.part === 'basics'
    ? `Nothing saved. Basics failed: ${error.message}`
    : `Basics saved, but Questions didn’t: ${error.message}`;
}

export function AboutYouForm({ me, questions, onSectionLayout, only, saveLabel = 'Save', onSaved }: Props) {
  const { draft, set, fillFromResume } = useAboutYouDraft(me, questions);
  const parse = useParseResume();
  const [proposals, setProposalState] = useState<{ result: ResumeParseResult; source: 'resume' | 'LinkedIn'; run: number } | null>(null);
  // Each new set of proposals gets its own run, so the panel starts with fresh choices.
  const setProposals = (next: { result: ResumeParseResult; source: 'resume' | 'LinkedIn' } | null) =>
    setProposalState((p) => next && { ...next, run: (p?.run ?? 0) + 1 });
  // The first upload prefills: blank Basics in the form, and list entries to pick from.
  const prefill = () =>
    parse.mutate(undefined, {
      onSuccess: (result) => {
        fillFromResume(result.basics);
        setProposals({ result, source: 'resume' });
      },
    });
  const save = useSaveProfile();
  const [showOptional, setShowOptional] = useState(false);
  const bodies = toSaveBodies(draft);
  const problem = 'problem' in bodies ? bodies.problem : null;
  const text = (key: keyof AboutYouDraft & keyof typeof textLabels) => (
    <TextField label={textLabels[key]} value={String(draft[key] ?? '')} onChange={(v) => set(key, v)} />
  );
  const section = (name: SectionName, children: ReactNode, raised?: boolean) => (
    only && only !== name ? null : <View style={[styles.section, raised && styles.raised]} onLayout={(e) => onSectionLayout?.(name, e.nativeEvent.layout.y)}>
      <Text style={styles.heading} accessibilityRole="header">{name}</Text>
      {children}
    </View>
  );

  return (
    <View style={styles.form}>
      {section('Basics', (
        <View style={styles.grid}>
          {text('fullName')}
          {text('email')}
          {text('phone')}
          <View style={[styles.field, styles.raised]}>
            <Text style={styles.label}>Home location</Text>
            {draft.homeLocation
              ? <Chip label={placeLabel(draft.homeLocation)} onRemove={() => set('homeLocation', null)} />
              : <LocationPicker chosen={[]} onPick={(place) => set('homeLocation', place)} />}
          </View>
          {text('postalCode')}
          {text('linkedinUrl')}
          {text('githubUrl')}
        </View>
      ), true)}

      {section('Resume', (
        <>
          <ResumeRow me={me} onFirstUpload={prefill} />
          {parse.isPending && <Text style={styles.muted}>Reading your resume…</Text>}
          {parse.error && <Text style={styles.error}>Couldn’t read your resume: {parse.error.message}</Text>}
          <LinkedinImportButton
            onImported={({ proposals: result, home }) => {
              fillFromResume(result.basics, home);
              setProposals({ result, source: 'LinkedIn' });
            }}
          />
          {proposals && (
            <ResumeProposals key={proposals.run} proposals={proposals.result} source={proposals.source} onDone={() => setProposals(null)} />
          )}
        </>
      ))}

      {!only && section('Questions', (
        <>
          <View style={styles.grid}>
            <ChoiceField label="Authorized to work in the US" value={draft.workAuthorized} onChange={(v) => set('workAuthorized', v)} />
            <ChoiceField label="Needs sponsorship" value={draft.needsSponsorship} onChange={(v) => set('needsSponsorship', v)} />
            {text('desiredSalary')}
            {text('startDate')}
            {text('noticeDays')}
            <ChoiceField label="Willing to relocate" value={draft.willingToRelocate} onChange={(v) => set('willingToRelocate', v)} />
            <ChoiceField label="Can commute" value={draft.canCommute} onChange={(v) => set('canCommute', v)} />
          </View>
          <Pressable onPress={() => setShowOptional((o) => !o)} accessibilityRole="button" accessibilityState={{ expanded: showOptional }}>
            <Text style={styles.link}>Optional: gender, race, veteran, disability {showOptional ? '▾' : '▸'}</Text>
          </Pressable>
          {showOptional && (
            <View style={styles.optional}>
              <Labeled label="Gender"><Choice label="Gender" options={genderOptions} value={draft.gender} onChange={(v) => set('gender', v)} /></Labeled>
              <Labeled label="Race"><Choice label="Race" options={raceOptions} value={draft.race} onChange={(v) => set('race', v)} /></Labeled>
              <Labeled label="Veteran"><Choice label="Veteran" options={veteranOptions} value={draft.veteran} onChange={(v) => set('veteran', v)} /></Labeled>
              <Labeled label="Disability"><Choice label="Disability" options={disabilityOptions} value={draft.disability} onChange={(v) => set('disability', v)} /></Labeled>
            </View>
          )}
        </>
      ))}

      {only !== 'Resume' && <View style={styles.footer}>
        {!only && !problem && !save.error && !save.isSuccess && (
          <Text style={styles.muted}>Save covers Basics and Questions; the sections below save as you change them.</Text>
        )}
        {problem && <Text style={styles.muted}>{problem}</Text>}
        {save.error && <Text style={styles.error}>{saveMessage(save.error)}</Text>}
        {save.isSuccess && !save.error && <Text style={styles.muted}>Saved.</Text>}
        <Button
          label={save.isPending ? 'Saving…' : saveLabel}
          variant="primary"
          disabled={problem !== null || save.isPending}
          onPress={() => 'basics' in bodies && save.mutate(bodies, { onSuccess: onSaved })}
        />
      </View>}
    </View>
  );
}

const textLabels = {
  fullName: 'Full name', email: 'Email', phone: 'Phone', postalCode: 'Postal code', linkedinUrl: 'LinkedIn',
  githubUrl: 'GitHub', desiredSalary: 'Desired salary', startDate: 'Start date (YYYY-MM-DD)', noticeDays: 'Notice period (days)',
} as const;

function Labeled({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      {children}
    </View>
  );
}

function TextField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <Labeled label={label}>
      <TextInput value={value} onChangeText={onChange} accessibilityLabel={label} autoCapitalize="none" style={styles.input} />
    </Labeled>
  );
}

function ChoiceField({ label, value, onChange }: { label: string; value: boolean | null; onChange: (v: boolean | null) => void }) {
  return <Labeled label={label}><Choice label={label} options={yesNo} value={value} onChange={onChange} /></Labeled>;
}

const styles = StyleSheet.create({
  form: { gap: 32 },
  section: { gap: 14 },
  raised: { zIndex: 10 },
  heading: { fontSize: 20, color: colors.text },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 16 },
  field: { gap: 6, minWidth: 220 },
  label: { fontSize: 13, color: colors.muted },
  input: { borderWidth: 1, borderColor: colors.border, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8, minWidth: 220, fontSize: 15 },
  optional: { gap: 14 },
  link: { color: colors.link },
  footer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 16, flexWrap: 'wrap' },
  muted: { color: colors.muted },
  error: { color: '#c92a2a' },
});
