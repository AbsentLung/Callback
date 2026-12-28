import {
  createEducationSchema, createWorkHistorySchema, degrees, type Education, type WorkHistory,
} from '@callback/shared';
import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { education, workHistory } from '../api/profile';
import { colors } from '../theme';
import { Button } from './Button';
import { Choice } from './Choice';

const year = (date: string | null) => (date ? date.slice(0, 4) : null);
const span = (start: string | null, end: string | null) =>
  [year(start), year(end) ?? (start ? 'now' : null)].filter(Boolean).join(' – ');
const orNull = (v: string) => (v.trim() === '' ? null : v.trim());

const degreeLabels: Record<(typeof degrees)[number], string> = {
  highSchool: 'High school', associate: 'Associate', bachelor: 'B.S./B.A.', master: 'Master’s', doctorate: 'Doctorate', other: 'Other',
};
const degreeOptions = degrees.map((value) => ({ value, label: degreeLabels[value] }));

// Rows with Edit, plus an Add link; the open form saves its own row straight away.
function HistoryList<T extends { id: number }>(props: {
  rows: T[];
  addLabel: string;
  title: (row: T) => string;
  dates: (row: T) => string;
  form: (row: T | null, close: () => void) => ReactNode;
}) {
  const [open, setOpen] = useState<number | 'new' | null>(null);
  const close = () => setOpen(null);
  return (
    <View style={styles.list}>
      {props.rows.map((row) =>
        open === row.id ? (
          <View key={row.id}>{props.form(row, close)}</View>
        ) : (
          <View key={row.id} style={styles.row}>
            <Text style={styles.title}>{props.title(row)}</Text>
            <Text style={styles.muted}>{props.dates(row)}</Text>
            <Pressable onPress={() => setOpen(row.id)} accessibilityRole="button" accessibilityLabel={`Edit ${props.title(row)}`}>
              <Text style={styles.link}>Edit</Text>
            </Pressable>
          </View>
        ),
      )}
      {open === 'new' ? props.form(null, close) : (
        <Pressable onPress={() => setOpen('new')} accessibilityRole="button">
          <Text style={styles.link}>+ {props.addLabel}</Text>
        </Pressable>
      )}
    </View>
  );
}

function Input({ label, value, onChange, width = 220 }: { label: string; value: string; onChange: (v: string) => void; width?: number }) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput value={value} onChangeText={onChange} accessibilityLabel={label} style={[styles.input, { width }]} />
    </View>
  );
}

// Save, Remove and Cancel for one row; a failed check or save shows under them.
function FormButtons({ onSave, onRemove, onCancel, problem, error }: {
  onSave: () => void; onRemove?: () => void; onCancel: () => void; problem: string | null; error: Error | null;
}) {
  return (
    <>
      <View style={styles.buttons}>
        <Button label="Save" variant="primary" onPress={onSave} disabled={problem !== null} />
        {onRemove && <Button label="Remove" onPress={onRemove} />}
        <Button label="Cancel" onPress={onCancel} />
      </View>
      {problem && <Text style={styles.muted}>{problem}</Text>}
      {error && <Text style={styles.error}>Couldn’t save: {error.message}</Text>}
    </>
  );
}

const datesProblem = 'Dates must look like 2018-04-01; leave the end blank if it’s current.';

function JobForm({ row, close }: { row: WorkHistory | null; close: () => void }) {
  const save = workHistory.useSave();
  const remove = workHistory.useRemove();
  const [f, setF] = useState({ company: row?.company ?? '', title: row?.title ?? '', start: row?.startDate ?? '', end: row?.endDate ?? '' });
  const parsed = createWorkHistorySchema.safeParse({ company: f.company, title: f.title, startDate: f.start.trim(), endDate: orNull(f.end) });
  const problem = parsed.success ? null : f.company.trim() && f.title.trim() ? datesProblem : 'Add the company and title.';
  return (
    <View style={styles.form} accessibilityLabel={row ? `Editing ${row.company}` : 'New experience'}>
      <View style={styles.fields}>
        <Input label="Company" value={f.company} onChange={(company) => setF({ ...f, company })} />
        <Input label="Title" value={f.title} onChange={(title) => setF({ ...f, title })} />
        <Input label="Started (YYYY-MM-DD)" value={f.start} onChange={(start) => setF({ ...f, start })} width={160} />
        <Input label="Ended (blank if current)" value={f.end} onChange={(end) => setF({ ...f, end })} width={160} />
      </View>
      <FormButtons
        problem={problem}
        error={save.error ?? remove.error}
        onSave={() => parsed.success && save.mutate({ id: row?.id, fields: parsed.data }, { onSuccess: close })}
        onRemove={row ? () => remove.mutate(row.id, { onSuccess: close }) : undefined}
        onCancel={close}
      />
    </View>
  );
}

function SchoolForm({ row, close }: { row: Education | null; close: () => void }) {
  const save = education.useSave();
  const remove = education.useRemove();
  const [f, setF] = useState({
    school: row?.school ?? '', degree: row?.degree ?? null, field: row?.fieldOfStudy ?? '',
    start: row?.startDate ?? '', end: row?.endDate ?? '', gpa: row?.gpa === null || !row ? '' : String(row.gpa),
  });
  const parsed = createEducationSchema.safeParse({
    school: f.school, degree: f.degree, fieldOfStudy: orNull(f.field), startDate: orNull(f.start), endDate: orNull(f.end),
    gpa: f.gpa.trim() === '' ? null : Number(f.gpa),
  });
  const problem = parsed.success ? null : !f.school.trim() || !f.degree ? 'Add the school and degree.' : 'Check the dates (2014-05-31) and GPA (0–5).';
  return (
    <View style={styles.form} accessibilityLabel={row ? `Editing ${row.school}` : 'New education'}>
      <View style={styles.fields}>
        <Input label="School" value={f.school} onChange={(school) => setF({ ...f, school })} width={300} />
        <Input label="Field of study" value={f.field} onChange={(field) => setF({ ...f, field })} />
        <Input label="Started (YYYY-MM-DD)" value={f.start} onChange={(start) => setF({ ...f, start })} width={160} />
        <Input label="Finished (YYYY-MM-DD)" value={f.end} onChange={(end) => setF({ ...f, end })} width={160} />
        <Input label="GPA" value={f.gpa} onChange={(gpa) => setF({ ...f, gpa })} width={80} />
      </View>
      <View style={styles.field}>
        <Text style={styles.label}>Degree</Text>
        <Choice label="Degree" options={degreeOptions} value={f.degree} onChange={(degree) => setF({ ...f, degree })} />
      </View>
      <FormButtons
        problem={problem}
        error={save.error ?? remove.error}
        onSave={() => parsed.success && save.mutate({ id: row?.id, fields: parsed.data }, { onSuccess: close })}
        onRemove={row ? () => remove.mutate(row.id, { onSuccess: close }) : undefined}
        onCancel={close}
      />
    </View>
  );
}

export function ExperienceSection() {
  const rows = workHistory.useList().data ?? [];
  return (
    <HistoryList
      rows={rows}
      addLabel="Add experience"
      title={(r) => `${r.company} · ${r.title}`}
      dates={(r) => span(r.startDate, r.endDate)}
      form={(row, close) => <JobForm row={row} close={close} />}
    />
  );
}

export function EducationSection() {
  const rows = education.useList().data ?? [];
  return (
    <HistoryList
      rows={rows}
      addLabel="Add education"
      title={(r) => [r.school, [degreeLabels[r.degree], r.fieldOfStudy].filter(Boolean).join(' ')].join(' · ')}
      dates={(r) => span(r.startDate, r.endDate)}
      form={(row, close) => <SchoolForm row={row} close={close} />}
    />
  );
}

const styles = StyleSheet.create({
  list: { gap: 10 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 24, borderWidth: 1, borderColor: colors.border, borderRadius: 12, padding: 14, maxWidth: 720 },
  title: { flex: 1, fontSize: 15, color: colors.text },
  form: { gap: 12, borderWidth: 1, borderColor: colors.border, borderRadius: 12, padding: 14, maxWidth: 900 },
  fields: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  field: { gap: 6 },
  label: { fontSize: 13, color: colors.muted },
  input: { borderWidth: 1, borderColor: colors.border, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8, fontSize: 15 },
  buttons: { flexDirection: 'row', gap: 10 },
  link: { color: colors.link },
  muted: { color: colors.muted },
  error: { color: '#c92a2a' },
});
