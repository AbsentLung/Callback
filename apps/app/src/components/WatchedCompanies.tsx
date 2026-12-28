import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useNamedSearch } from '../api/searchProfiles';
import { useWatch, useWatchedCompanies } from '../api/watchedCompanies';
import { SearchDropdown } from './SearchDropdown';
import { WatchedCompanyCard } from './WatchedCompanyCard';
import { colors } from '../theme';

// A typed name with no exact match becomes a "new company" choice; its id is never sent.
const newCompanyId = -1;

// The Companies to watch screen's contents, also a step of first-launch setup.
export function WatchedCompanies() {
  const watched = useWatchedCompanies();
  const watch = useWatch();
  const [q, setQ] = useState('');
  const found = useNamedSearch('companies', q).data ?? [];
  const typed = q.trim();
  const exact = found.some((c) => c.name.toLowerCase() === typed.toLowerCase());
  const choices = exact || typed === '' ? found : [...found, { id: newCompanyId, name: typed }];

  return (
    <View style={styles.wrap}>
      <Text style={styles.muted}>
        Callback checks each company’s own job board (Greenhouse, Lever or Ashby) for new openings. Add a board for every company you watch.
      </Text>
      <SearchDropdown
        label="Watch a company"
        placeholder="🔍 Watch a company"
        q={q}
        onChangeQ={setQ}
        results={choices}
        itemLabel={(c) => (c.id === newCompanyId ? `new company “${c.name}”` : c.name)}
        onPick={(c) => watch.mutate(c.id === newCompanyId ? { name: c.name } : { companyId: c.id })}
      />
      {watch.error && <Text style={styles.error}>Couldn’t watch that company: {watch.error.message}</Text>}
      {watched.error && <Text style={styles.error}>Couldn’t load your companies: {watched.error.message}</Text>}
      {watched.data?.length === 0 && <Text style={styles.muted}>You’re not watching any companies yet.</Text>}
      <View style={styles.list}>
        {watched.data?.map((company) => <WatchedCompanyCard key={company.id} company={company} />)}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 16 },
  muted: { color: colors.muted },
  error: { color: '#c92a2a' },
  list: { gap: 12, zIndex: -1 },
});
