import { applySteps, type applyStepSchema } from '@callback/shared';
import { StyleSheet, Text, View } from 'react-native';
import type { z } from 'zod';
import { colors } from '../theme';

export type ApplyStep = z.infer<typeof applyStepSchema>;

const labels: Record<ApplyStep, string> = {
  opening: 'Opening form',
  reading: 'Reading questions',
  drafting: 'Drafting',
  waitingForYou: 'Waiting for you',
  submitting: 'Submitting',
};

export function StepTracker({ current }: { current: ApplyStep }) {
  const currentIndex = applySteps.indexOf(current);
  return (
    <View style={styles.row} accessibilityLabel={`Step: ${labels[current]}`}>
      {applySteps.map((step, index) => {
        const status = index < currentIndex ? 'done' : index === currentIndex ? 'current' : 'todo';
        return (
          <View key={step} style={styles.step}>
            {index > 0 && <View style={styles.line} />}
            <View style={[styles.dot, styles[status]]}>
              <Text style={styles.check}>{status === 'done' ? '✓' : ''}</Text>
            </View>
            <Text style={[styles.label, status === 'todo' && styles.muted]}>{labels[step]}</Text>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', rowGap: 8 },
  step: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  line: { width: 40, height: 2, backgroundColor: colors.border, marginHorizontal: 8 },
  dot: { width: 24, height: 24, borderRadius: 12, borderWidth: 2, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  done: { backgroundColor: colors.primary },
  current: { backgroundColor: colors.attention },
  todo: { backgroundColor: '#fff' },
  check: { fontSize: 12, color: colors.text },
  label: { fontSize: 15, color: colors.text },
  muted: { color: colors.muted },
});
