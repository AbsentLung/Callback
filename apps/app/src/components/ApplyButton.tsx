import { applyModes } from '@callback/shared';
import { useMe } from '../api/me';
import type { ApplyMode } from '../api/schemas';
import { Button } from './Button';
import { Menu } from './Menu';

export const modeLabels: Record<ApplyMode, string> = {
  A: 'A · Review every answer',
  B: 'B · Fill screen by screen',
  C: 'C · Autopilot',
};

export function ApplyButton({ onApply }: { onApply: (mode: ApplyMode) => void }) {
  const defaultMode = useMe().data?.defaultMode;
  return (
    <Menu
      items={applyModes.map((mode) => ({
        key: mode,
        label: mode === defaultMode ? `${modeLabels[mode]} (default)` : modeLabels[mode],
      }))}
      onSelect={(key) => {
        const mode = applyModes.find((m) => m === key);
        if (mode) onApply(mode);
      }}
      opensUp
      trigger={(open) => <Button label="Apply ▾" variant="primary" onPress={open} accessibilityLabel="Apply, choose mode" />}
    />
  );
}
