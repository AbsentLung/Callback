import { applyModes, type MeView, patchMeSchema } from '@callback/shared';
import { useRouter } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useMe, useUpdateMe } from '../api/me';
import { modeLabels } from '../components/ApplyButton';
import { Button } from '../components/Button';
import { Checkbox } from '../components/Checkbox';
import { Choice } from '../components/Choice';
import { colors } from '../theme';

const modeOptions = applyModes.map((value) => ({ value, label: modeLabels[value] }));
const autopilotOptions = [
  { value: 'answeredOnly', label: 'Saved answers only' },
  { value: 'confident', label: 'Saved answers + confident drafts' },
] as const;

export default function SettingsScreen() {
  const me = useMe().data;
  // Keyed so the form starts from the saved settings once they load.
  return <View style={styles.backdrop}>{me && <SettingsPanel key={me.id} me={me} />}</View>;
}

function SettingsPanel({ me }: { me: MeView }) {
  const router = useRouter();
  const update = useUpdateMe();
  const [capMax, setCapMax] = useState(String(me.companyCapMax));
  const [capDays, setCapDays] = useState(String(me.companyCapDays));
  const [mode, setMode] = useState(me.defaultMode);
  const [autopilot, setAutopilot] = useState(me.autopilot);
  const [skipCoverLetter, setSkipCoverLetter] = useState(me.skipCoverLetter);
  const patch = patchMeSchema.safeParse({
    companyCapMax: Number(capMax), companyCapDays: Number(capDays), defaultMode: mode, autopilot, skipCoverLetter,
  });
  const close = () => (router.canGoBack() ? router.back() : router.replace('/matches'));

  return (
    <View style={styles.panel} accessibilityLabel="Settings" accessibilityRole="none">
      <View style={styles.header}>
        <Text style={styles.title} accessibilityRole="header">Settings</Text>
        <Pressable onPress={close} accessibilityRole="button" accessibilityLabel="Close settings" hitSlop={8}>
          <Text style={styles.close}>×</Text>
        </Pressable>
      </View>

      <Row label="Company cap" note="Skip a company once you hit this.">
        <View style={styles.cap}>
          <NumberInput label="Applications per company" value={capMax} onChange={setCapMax} />
          <Text>apps per</Text>
          <NumberInput label="Cap window in days" value={capDays} onChange={setCapDays} />
          <Text>days</Text>
        </View>
      </Row>
      <Row label="Default apply mode">
        <Choice label="Default apply mode" options={modeOptions} value={mode} onChange={(v) => v && setMode(v)} />
      </Row>
      <Row label="Autopilot answers" note="What mode C may answer without you.">
        <Choice label="Autopilot answers" options={autopilotOptions} value={autopilot} onChange={(v) => v && setAutopilot(v)} />
      </Row>
      <Row label="Cover letters">
        <Checkbox label="Skip unless required" checked={skipCoverLetter} onToggle={() => setSkipCoverLetter((s) => !s)} />
      </Row>

      <View style={styles.footer}>
        {!patch.success && <Text style={styles.muted}>The cap must be 1–100 applications per 1–3650 days.</Text>}
        {update.error && <Text style={styles.error}>Couldn’t save: {update.error.message}</Text>}
        {update.isSuccess && <Text style={styles.muted}>Saved.</Text>}
        <Button
          label={update.isPending ? 'Saving…' : 'Save'}
          variant="primary"
          disabled={!patch.success || update.isPending}
          onPress={() => patch.success && update.mutate(patch.data)}
        />
      </View>
    </View>
  );
}

function Row({ label, note, children }: { label: string; note?: string; children: ReactNode }) {
  return (
    <View style={styles.row}>
      <View style={styles.rowLabel}>
        <Text style={styles.label}>{label}</Text>
        {note && <Text style={styles.note}>{note}</Text>}
      </View>
      <View style={styles.control}>{children}</View>
    </View>
  );
}

function NumberInput({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <TextInput value={value} onChangeText={onChange} keyboardType="number-pad" accessibilityLabel={label} style={styles.number} />
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, alignItems: 'center', paddingTop: 48, paddingHorizontal: 16, backgroundColor: 'rgba(0,0,0,0.04)' },
  panel: { width: '100%', maxWidth: 720, gap: 24, padding: 28, borderWidth: 1, borderColor: colors.border, borderRadius: 14, backgroundColor: '#fff' },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  title: { fontSize: 24, color: colors.text },
  close: { fontSize: 24, color: colors.muted },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 16, alignItems: 'flex-start' },
  rowLabel: { width: 300, gap: 4 },
  label: { fontSize: 17, color: colors.text },
  note: { fontSize: 12, color: colors.muted },
  control: { flex: 1, minWidth: 280 },
  cap: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  number: { width: 56, borderWidth: 1, borderColor: colors.border, borderRadius: 8, paddingVertical: 6, textAlign: 'center', fontSize: 15 },
  footer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 16, flexWrap: 'wrap' },
  muted: { color: colors.muted },
  error: { color: '#c92a2a' },
});
