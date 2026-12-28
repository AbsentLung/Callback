import type { MeView } from '@callback/shared';
import * as DocumentPicker from 'expo-document-picker';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { API_URL } from '../api/client';
import { useUploadResume } from '../api/profile';
import { colors } from '../theme';
import { Button } from './Button';

const resumeTypes = ['application/pdf', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'];
const uploadedOn = (iso: string) => new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

// Uploading saves straight away; it isn't part of the page's Save.
export function ResumeRow({ me, onFirstUpload }: { me: MeView; onFirstUpload: () => void }) {
  const upload = useUploadResume();
  const pick = async () => {
    const result = await DocumentPicker.getDocumentAsync({ type: resumeTypes, copyToCacheDirectory: true });
    const asset = result.canceled ? undefined : result.assets[0];
    if (!asset) return;
    // Web gives a File; native gives a local uri that fetch can read as a Blob.
    const blob = asset.file ?? (await (await fetch(asset.uri)).blob());
    const first = !me.hasResume;
    upload.mutate({ blob, name: asset.name }, { onSuccess: () => first && onFirstUpload() });
  };
  return (
    <View style={styles.wrap}>
      <View style={styles.row}>
        {me.hasResume ? (
          <Pressable onPress={() => Linking.openURL(`${API_URL}/me/resume`)} accessibilityRole="link">
            <Text style={styles.file}>
              📄 {me.resumeName ?? 'Resume'}
              {me.resumeUploadedAt && ` · uploaded ${uploadedOn(me.resumeUploadedAt)}`}
            </Text>
          </Pressable>
        ) : (
          <Text style={styles.muted}>No resume yet.</Text>
        )}
        <Button
          label={upload.isPending ? 'Uploading…' : me.hasResume ? 'Replace' : 'Upload resume'}
          accessibilityLabel={me.hasResume ? 'Replace resume' : 'Upload resume'}
          disabled={upload.isPending}
          onPress={pick}
        />
      </View>
      {upload.error && <Text style={styles.error}>Couldn’t upload that resume: {upload.error.message}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 16, borderWidth: 1, borderColor: colors.border, borderRadius: 12, padding: 12, maxWidth: 560 },
  file: { color: colors.link, fontSize: 15 },
  muted: { color: colors.muted, fontSize: 15 },
  error: { color: '#c92a2a' },
});
