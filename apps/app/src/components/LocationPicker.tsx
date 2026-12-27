import type { Location } from '@callback/shared';
import { useState } from 'react';
import { useLocationSearch } from '../api/searchProfiles';
import { SearchDropdown } from './SearchDropdown';

// "Manhattan · New York City": the place and its nearest parent.
export const placeLabel = (l: Location) => (l.path[0] ? `${l.name} · ${l.path[0]}` : l.name);

export function LocationPicker({ chosen, onPick }: { chosen: Location[]; onPick: (place: Location) => void }) {
  const [q, setQ] = useState('');
  const results = (useLocationSearch(q).data ?? []).filter((l) => !chosen.some((c) => c.id === l.id));
  return (
    <SearchDropdown
      label="Search places"
      placeholder="🔍 Search places"
      q={q}
      onChangeQ={setQ}
      results={results}
      itemLabel={placeLabel}
      onPick={onPick}
    />
  );
}
