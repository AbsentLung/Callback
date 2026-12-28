import type { Location, ResumeParseResult } from '@callback/shared';
import * as DocumentPicker from 'expo-document-picker';
import { StyleSheet, Text, View } from 'react-native';
import { useLinkedinImport } from '../api/profile';
import { colors } from '../theme';
import { Button } from './Button';

type Props = { onImported: (result: { proposals: ResumeParseResult; home: Location | null }) => void };

// LinkedIn's "Get a copy of your data" ZIP; Core reads it and keeps nothing.
export function LinkedinImportButton({ onImported }: Props) {
  const importZip = useLinkedinImport();
  const pick = async () => {
    const result = await DocumentPicker.getDocumentAsync({ type: ['application/zip', 'application/x-zip-compressed'], copyToCacheDirectory: true });
    const asset = result.canceled ? undefined : result.assets[0];
    if (!asset) return;
    const blob = asset.file ?? (await (await fetch(asset.uri)).blob());
    importZip.mutate({ blob, name: asset.name }, { onSuccess: onImported });
  };
  return (
    <View style={styles.wrap}>
      <View style={styles.row}>
        <Button label={importZip.isPending ? 'Reading…' : 'Import from LinkedIn'} disabled={importZip.isPending} onPress={pick} />
        <Text style={styles.muted}>Upload the ZIP from LinkedIn’s “Get a copy of your data”.</Text>
      </View>
      {importZip.error && <Text style={styles.error}>Couldn’t import that file: {importZip.error.message}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, flexWrap: 'wrap' },
  muted: { color: colors.muted },
  error: { color: '#c92a2a' },
});
