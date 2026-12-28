import { useRef } from 'react';
import { Pressable, ScrollView, type ScrollViewInstance, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useMe } from '../api/me';
import { useQuestions } from '../api/profile';
import { AboutYouForm, type SectionName } from '../components/AboutYouForm';
import { colors } from '../theme';

const sections: SectionName[] = ['Basics', 'Resume', 'Questions'];

export default function ProfileScreen() {
  const me = useMe();
  const questions = useQuestions();
  const wide = useWindowDimensions().width >= 900;
  const scroll = useRef<ScrollViewInstance>(null);
  const offsets = useRef<Partial<Record<SectionName, number>>>({});
  const error = me.error ?? questions.error;

  return (
    <View style={styles.page}>
      {wide && (
        <View style={styles.nav}>
          {sections.map((name) => (
            <Pressable
              key={name}
              onPress={() => scroll.current?.scrollTo({ y: offsets.current[name] ?? 0, animated: true })}
              accessibilityRole="link"
              style={styles.navItem}
            >
              <Text>{name}</Text>
            </Pressable>
          ))}
        </View>
      )}
      <ScrollView ref={scroll} contentContainerStyle={styles.content} accessibilityLabel="Profile">
        {error && <Text style={styles.error}>Couldn’t load your profile: {error.message}</Text>}
        {me.data && questions.data && (
          <AboutYouForm
            me={me.data}
            questions={questions.data}
            onSectionLayout={(name, y) => {
              offsets.current[name] = y;
            }}
          />
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, flexDirection: 'row', gap: 24, padding: 24 },
  nav: { width: 200, gap: 10 },
  navItem: { borderWidth: 1, borderColor: colors.border, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 10 },
  content: { paddingBottom: 48, maxWidth: 1040 },
  error: { color: '#c92a2a' },
});
