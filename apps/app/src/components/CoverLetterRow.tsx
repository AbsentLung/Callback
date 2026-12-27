import * as DocumentPicker from 'expo-document-picker';
import { StyleSheet, Text, View } from 'react-native';
import { useUploadCoverLetter } from '../api/applications';
import { colors } from '../theme';
import { Button } from './Button';

const coverLetterTypes = [
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
];

export function CoverLetterRow({ applicationId, attached }: { applicationId: number; attached: boolean }) {
  const upload = useUploadCoverLetter(applicationId);

  const pick = async () => {
    const result = await DocumentPicker.getDocumentAsync({ type: coverLetterTypes, copyToCacheDirectory: true });
    const asset = result.canceled ? undefined : result.assets[0];
    if (!asset) return;
    // Web gives a File; native gives a local uri that fetch can read as a Blob.
    const blob = asset.file ?? (await (await fetch(asset.uri)).blob());
    upload.mutate({ blob, name: asset.name });
  };

  return (
    <View style={[styles.row, !attached && styles.dashed]}>
      <View style={styles.text}>
        <Text style={attached ? styles.label : styles.muted}>
          {attached ? '📄 Cover letter attached' : 'Cover letter (not required)'}
        </Text>
        {upload.error && <Text style={styles.error}>{upload.error.message}</Text>}
      </View>
      <Button
        label={upload.isPending ? 'Uploading…' : attached ? 'Replace' : '+ Upload'}
        accessibilityLabel={attached ? 'Replace cover letter' : 'Upload cover letter'}
        onPress={pick}
        disabled={upload.isPending}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flex: 1,
    minWidth: 260,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    padding: 10,
    paddingLeft: 14,
  },
  dashed: { borderStyle: 'dashed' },
  text: { flexShrink: 1, gap: 4 },
  label: { color: colors.text },
  muted: { color: colors.muted },
  error: { color: '#c92a2a' },
});
