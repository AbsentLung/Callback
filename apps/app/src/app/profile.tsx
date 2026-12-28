import { useRef } from 'react';
import { Pressable, ScrollView, type ScrollViewInstance, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useMe } from '../api/me';
import { useQuestions } from '../api/profile';
import type { ReactNode } from 'react';
import { AboutYouForm, type SectionName } from '../components/AboutYouForm';
import { EducationSection, ExperienceSection } from '../components/HistorySections';
import { SkillsSection } from '../components/SkillsSection';
import { colors } from '../theme';

const sections: SectionName[] = ['Basics', 'Resume', 'Questions', 'Skills', 'Experience', 'Education'];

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
        {me.data && (
          <>
            {listSection('Skills', <SkillsSection />, offsets.current, true)}
            {listSection('Experience', <ExperienceSection />, offsets.current)}
            {listSection('Education', <EducationSection />, offsets.current)}
          </>
        )}
      </ScrollView>
    </View>
  );
}

// Skills, experience and education save as they change, so they sit outside the form's Save.
function listSection(name: SectionName, children: ReactNode, offsets: Partial<Record<SectionName, number>>, raised?: boolean) {
  return (
    <View style={[styles.section, raised && styles.raised]} onLayout={(e) => { offsets[name] = e.nativeEvent.layout.y; }}>
      <Text style={styles.heading} accessibilityRole="header">{name}</Text>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: 14 },
  raised: { zIndex: 10 },
  heading: { fontSize: 20, color: colors.text },
  page: { flex: 1, flexDirection: 'row', gap: 24, padding: 24 },
  nav: { width: 200, gap: 10 },
  navItem: { borderWidth: 1, borderColor: colors.border, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 10 },
  content: { paddingBottom: 48, maxWidth: 1040, gap: 32 },
  error: { color: '#c92a2a' },
});
