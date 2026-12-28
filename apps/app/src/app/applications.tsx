import { applicationTabs, applicationTabSchema, type ApplicationListItem, type ApplicationTab } from '@callback/shared';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { FlatList, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { useApplicationList, useDismiss, useResolve, useRetry } from '../api/applications';
import { ApplicationDetailPane } from '../components/ApplicationDetailPane';
import { ApplicationRow } from '../components/ApplicationRow';
import { Button } from '../components/Button';
import { NeedsYouRow } from '../components/NeedsYouRow';
import { Tabs } from '../components/Tabs';
import { colors } from '../theme';

const tabLabels: Record<ApplicationTab, string> = { needsYou: 'Needs you', applied: 'Applied' };
const twoPaneMinWidth = 900;

export default function ApplicationsScreen() {
  const wide = useWindowDimensions().width >= twoPaneMinWidth;
  // The tab lives in the URL so the top bar's "Needs you" link can open it.
  const params = useLocalSearchParams<{ tab?: string }>();
  const tab = applicationTabSchema.catch('applied').parse(params.tab);
  const [q, setQ] = useState('');
  const list = useApplicationList(tab, q);
  const items = list.data?.pages.flatMap((page) => page.items) ?? [];
  const counts = list.data?.pages[0]?.counts;
  const [chosenId, setChosenId] = useState<number>();
  const selected = items.find((a) => a.id === chosenId) ?? (wide ? items[0] : undefined);
  const retry = useRetry();
  const dismiss = useDismiss();
  const resolve = useResolve();
  const actionError = retry.error ?? dismiss.error ?? resolve.error;

  // Drafts waiting means the stuck spot is review; otherwise Apply has to run again.
  const resume = (a: ApplicationListItem) => {
    if (a.handoff === null || a.handoff === 'newQuestions') return router.push(`/apply/${a.id}`);
    // Retry starts a new attempt with its own id; open that one.
    retry.mutate(a.id, { onSuccess: (next) => router.push(`/apply/${next.id}`) });
  };

  if (!wide && selected) {
    return (
      <View style={styles.screen}>
        <Button label="← Back to applications" onPress={() => setChosenId(undefined)} />
        <ApplicationDetailPane key={selected.id} applicationId={selected.id} />
      </View>
    );
  }

  return (
    <View style={styles.screen}>
      <View style={styles.toolbar}>
        <Tabs
          tabs={applicationTabs.map((key) => ({ key, label: tabLabels[key], count: counts?.[key] }))}
          active={tab}
          onChange={(next) => router.setParams({ tab: next })}
        />
        <TextInput
          value={q}
          onChangeText={setQ}
          placeholder="🔍 Search company or title"
          placeholderTextColor={colors.muted}
          accessibilityLabel="Search company or title"
          style={styles.search}
        />
      </View>

      {actionError && <Text style={styles.error}>{actionError.message}</Text>}
      {list.error && <Text style={styles.error}>Couldn’t load applications: {list.error.message}</Text>}

      <View style={styles.panes}>
        <FlatList
          style={styles.list}
          accessibilityLabel="Applications"
          data={items}
          keyExtractor={(a) => String(a.id)}
          ItemSeparatorComponent={Separator}
          renderItem={({ item }) =>
            tab === 'needsYou' ? (
              <NeedsYouRow
                application={item}
                selected={wide && item.id === selected?.id}
                busy={retry.isPending || dismiss.isPending || resolve.isPending}
                onSelect={() => setChosenId(item.id)}
                onResume={() => resume(item)}
                onDismiss={() => dismiss.mutate(item.id)}
                onResolve={(submitted) => resolve.mutate({ id: item.id, submitted })}
              />
            ) : (
              <ApplicationRow application={item} selected={wide && item.id === selected?.id} onSelect={() => setChosenId(item.id)} />
            )
          }
          onEndReached={() => {
            if (list.hasNextPage && !list.isFetchingNextPage) list.fetchNextPage();
          }}
          onEndReachedThreshold={0.5}
          ListEmptyComponent={list.data ? <Text style={styles.muted}>{q.trim() ? 'No matches.' : 'Nothing here yet.'}</Text> : undefined}
        />
        {wide && selected && <ApplicationDetailPane key={selected.id} applicationId={selected.id} />}
      </View>
    </View>
  );
}

const Separator = () => <View style={styles.separator} />;

const styles = StyleSheet.create({
  screen: { flex: 1, padding: 24, gap: 20 },
  toolbar: { flexDirection: 'row', alignItems: 'center', gap: 24, flexWrap: 'wrap' },
  search: { borderWidth: 1, borderColor: colors.border, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8, minWidth: 260, fontSize: 15 },
  panes: { flex: 1, flexDirection: 'row', gap: 24 },
  list: { flex: 1, maxWidth: 760 },
  separator: { height: 16 },
  muted: { color: colors.muted },
  error: { color: '#c92a2a' },
});
