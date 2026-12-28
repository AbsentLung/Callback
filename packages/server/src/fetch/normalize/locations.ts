import { locationKinds } from '@callback/shared';

export type LocationRow = {
  id: number;
  name: string;
  kind: (typeof locationKinds)[number];
  parentId: number | null;
  population?: number | null;
};

export type ResolvedLocation = { locationId: number | null; remote: boolean };

const countryAliases: Record<string, string> = {
  us: 'united states', usa: 'united states', 'u.s.': 'united states', 'u.s.a.': 'united states',
  'united states of america': 'united states', america: 'united states',
  uk: 'united kingdom', 'u.k.': 'united kingdom', gb: 'united kingdom', 'great britain': 'united kingdom',
  england: 'united kingdom', scotland: 'united kingdom', wales: 'united kingdom',
  de: 'germany', deutschland: 'germany', fr: 'france', nyc: 'new york city', sf: 'san francisco',
};

const usStates =
  'AL Alabama|AK Alaska|AZ Arizona|AR Arkansas|CA California|CO Colorado|CT Connecticut|DE Delaware|' +
  'DC District of Columbia|FL Florida|GA Georgia|HI Hawaii|ID Idaho|IL Illinois|IN Indiana|IA Iowa|' +
  'KS Kansas|KY Kentucky|LA Louisiana|ME Maine|MD Maryland|MA Massachusetts|MI Michigan|MN Minnesota|' +
  'MS Mississippi|MO Missouri|MT Montana|NE Nebraska|NV Nevada|NH New Hampshire|NJ New Jersey|' +
  'NM New Mexico|NY New York|NC North Carolina|ND North Dakota|OH Ohio|OK Oklahoma|OR Oregon|' +
  'PA Pennsylvania|RI Rhode Island|SC South Carolina|SD South Dakota|TN Tennessee|TX Texas|UT Utah|' +
  'VT Vermont|VA Virginia|WA Washington|WV West Virginia|WI Wisconsin|WY Wyoming';

// A two-letter part after a city is a US state ("Miami, FL"); alone, "DE" stays Germany.
const stateCodes = new Map(
  usStates.split('|').map((s) => [s.slice(0, 2).toLowerCase(), s.slice(3).toLowerCase()] as const),
);

const noise = /^(remote|hybrid|on-?site|in office|office|hq|headquarters|anywhere|global|worldwide)$/;

function splitParts(raw: string): string[] {
  return raw
    .toLowerCase()
    .split(/[,()/|;]|\s[-–]\s/)
    .map((p) => p.replace(/^greater\s+/, '').replace(/\s+(area|metro|region)$/, '').trim())
    .filter((p) => p && !noise.test(p));
}

// "London" alone: the London far larger than every other one (10x the next), else no guess.
const dominance = 10;
function clearlyLargestCity(places: LocationRow[]): number | null {
  if (places.length < 2 || !places.every((p) => p.kind === 'city' && p.population)) return null;
  const [top, next] = [...places].sort((a, b) => b.population! - a.population!);
  return top!.population! >= dominance * next!.population! ? top!.id : null;
}

export function createLocationResolver(rows: LocationRow[]): (raw: string) => ResolvedLocation {
  const byId = new Map(rows.map((r) => [r.id, r]));
  const byName = new Map<string, LocationRow[]>();
  const index = (key: string, r: LocationRow) => byName.set(key, [...(byName.get(key) ?? []), r]);
  for (const r of rows) {
    index(r.name.toLowerCase(), r);
    // "New York" in a posting means the city row "New York City".
    if (r.kind === 'city' && / city$/i.test(r.name)) index(r.name.toLowerCase().replace(/ city$/, ''), r);
  }

  const chain = (r: LocationRow): Set<number> => {
    const ids = new Set<number>();
    for (let n: LocationRow | undefined = r; n && !ids.has(n.id); n = n.parentId ? byId.get(n.parentId) : undefined) ids.add(n.id);
    return ids;
  };
  const depth = (r: LocationRow) => locationKinds.indexOf(r.kind);

  function candidates(part: string, position: number): LocationRow[] {
    const state = position > 0 && part.length === 2 ? stateCodes.get(part) : undefined;
    return byName.get(state ?? countryAliases[part] ?? part) ?? [];
  }

  return (raw) => {
    const remote = /\bremote\b/i.test(raw);
    const parts = splitParts(raw).map(candidates);
    // Strict: a part we can't place (an unseeded state or country) means we don't guess.
    if (parts.length === 0 || parts.some((c) => c.length === 0)) return { locationId: null, remote };

    const consistent = parts.flat().filter((c) => {
      const ids = chain(c);
      return parts.every((cands) => cands.some((x) => ids.has(x.id)));
    });
    const deepest = Math.max(...consistent.map(depth));
    const best = [...new Set(consistent.filter((c) => depth(c) === deepest))];
    return { locationId: best.length === 1 ? best[0]!.id : clearlyLargestCity(best), remote };
  };
}
