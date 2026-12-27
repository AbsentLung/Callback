import type { Location, PutSearchProfile, SearchProfileView } from '@callback/shared';
import { useState } from 'react';

export type ProfileDraft = Omit<SearchProfileView, 'id'>;
export type Flag = 'remoteOk' | 'hybridOk' | 'onsiteOk' | 'fullTimeOk' | 'partTimeOk' | 'contractOk' | 'internOk';

const ids = (list: { id: number }[]) => list.map((item) => item.id);

// The view shows names; the save takes ids.
export function toPutBody({ locations, exclusions: e, ...fields }: ProfileDraft): PutSearchProfile {
  return {
    ...fields,
    locationIds: ids(locations),
    exclusions: {
      keywords: e.keywords,
      companyIds: ids(e.companies),
      skillIds: ids(e.skills),
      marketIds: ids(e.markets),
      companySizeIds: ids(e.companySizes),
      sourceIds: ids(e.sources),
    },
  };
}

export function draftProblem(d: ProfileDraft): string | null {
  if (!d.name.trim()) return 'Give the profile a name.';
  if (d.salaryCeiling !== null && d.salaryCeiling < d.salaryFloor) return 'The ceiling is below the floor.';
  return null;
}

// "$180,000" or "180000" → 180000; blank → null.
export function parseMoney(text: string): number | null {
  const digits = text.replace(/[^0-9]/g, '');
  return digits ? Number(digits) : null;
}

const withoutId = ({ id: _id, ...draft }: SearchProfileView): ProfileDraft => draft;

export function useProfileDraft(view: SearchProfileView) {
  const [draft, setDraft] = useState<ProfileDraft>(() => withoutId(view));
  const set = (change: Partial<ProfileDraft>) => setDraft((d) => ({ ...d, ...change }));
  return {
    draft,
    set,
    toggle: (flag: Flag) => setDraft((d) => ({ ...d, [flag]: !d[flag] })),
    addTitle: (title: string) =>
      setDraft((d) => (title.trim() && !d.jobTitles.includes(title.trim()) ? { ...d, jobTitles: [...d.jobTitles, title.trim()] } : d)),
    removeTitle: (title: string) => setDraft((d) => ({ ...d, jobTitles: d.jobTitles.filter((t) => t !== title) })),
    addLocation: (place: Location) =>
      setDraft((d) => (d.locations.some((l) => l.id === place.id) ? d : { ...d, locations: [...d.locations, place] })),
    removeLocation: (id: number) => setDraft((d) => ({ ...d, locations: d.locations.filter((l) => l.id !== id) })),
  };
}
