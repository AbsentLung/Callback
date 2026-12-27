import type { Exclusions, NamedExclusions } from '@callback/shared';
import { inArray, sql } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import { companies, companySizes, markets, skills, sources } from '../../db/schema/index.js';
import type { LlmProvider } from '../../llm/llm.js';
import { HttpError } from '../errors.js';
import { nameExclusions } from './detail.js';
import { uniqueIds, uniqueText } from './replace.js';

type Named = { id: number; name: string };

export type ProposedNames = {
  keywords: string[];
  companies: string[];
  skills: string[];
  markets: string[];
  companySizes: string[];
  sources: string[];
};

function systemPrompt(marketNames: string[], sizeLabels: string[], sourceNames: string[]): string {
  return `You turn a job seeker's dealbreakers into filters. Return one JSON object with these keys, each a list of strings:
"keywords": words or short phrases that rule a job out (e.g. "on-call", "web3"),
"companies": company names they never want,
"skills": technologies they won't work with,
"markets": only from [${marketNames.join(', ')}],
"companySizes": only from [${sizeLabels.join(', ')}],
"sources": job boards to skip, only from [${sourceNames.join(', ')}].
Only include what the text clearly says. Use empty lists for the rest.`;
}

// Each list is checked on its own; a bad or missing list just becomes empty.
export function parseNamesReply(reply: string): ProposedNames {
  let json: unknown;
  try {
    json = JSON.parse(reply);
  } catch {
    throw new HttpError(502, "Couldn't read the dealbreakers; try again");
  }
  if (typeof json !== 'object' || json === null || Array.isArray(json)) {
    throw new HttpError(502, "Couldn't read the dealbreakers; try again");
  }
  const raw = json as Record<string, unknown>;
  const strings = (v: unknown) =>
    Array.isArray(v)
      ? v.filter((s): s is string => typeof s === 'string').map((s) => s.trim())
        .filter((s) => s.length > 0 && s.length <= 100)
      : [];
  return {
    keywords: strings(raw.keywords),
    companies: strings(raw.companies),
    skills: strings(raw.skills),
    markets: strings(raw.markets),
    companySizes: strings(raw.companySizes),
    sources: strings(raw.sources),
  };
}

const byLowerName = (rows: Named[]) => new Map(rows.map((r) => [r.name.toLowerCase(), r.id]));

function pick(names: string[], known: Map<string, number>): { ids: number[]; unknown: string[] } {
  const ids: number[] = [];
  const unknown: string[] = [];
  for (const name of names) {
    const id = known.get(name.toLowerCase());
    if (id === undefined) unknown.push(name);
    else ids.push(id);
  }
  return { ids: uniqueIds(ids), unknown };
}

async function findByLowerName(db: Db, table: typeof companies | typeof skills, names: string[]) {
  if (names.length === 0) return new Map<string, number>();
  const lower = names.map((n) => n.toLowerCase());
  const rows = await db
    .select({ id: table.id, name: table.name })
    .from(table)
    .where(inArray(sql`lower(${table.name})`, lower));
  return byLowerName(rows);
}

// Names become ids. Unknown companies and skills still count as dealbreakers, as keywords;
// markets, sizes and sources outside the fixed lists are dropped.
export async function resolveNames(db: Db, names: ProposedNames): Promise<Exclusions> {
  const [marketRows, sizeRows, sourceRows, companyIds, skillIds] = await Promise.all([
    db.select({ id: markets.id, name: markets.name }).from(markets),
    db.select({ id: companySizes.id, name: companySizes.label }).from(companySizes),
    db.select({ id: sources.id, name: sources.name }).from(sources),
    findByLowerName(db, companies, names.companies),
    findByLowerName(db, skills, names.skills),
  ]);
  const company = pick(names.companies, companyIds);
  const skill = pick(names.skills, skillIds);
  return {
    keywords: uniqueText([...names.keywords, ...company.unknown, ...skill.unknown]).slice(0, 200),
    companyIds: company.ids,
    skillIds: skill.ids,
    marketIds: pick(names.markets, byLowerName(marketRows)).ids,
    companySizeIds: pick(names.companySizes, byLowerName(sizeRows)).ids,
    sourceIds: pick(names.sources, byLowerName(sourceRows)).ids,
  };
}

export async function parseExclusions(db: Db, llm: LlmProvider, text: string): Promise<NamedExclusions> {
  const [marketRows, sizeRows, sourceRows] = await Promise.all([
    db.select({ name: markets.name }).from(markets),
    db.select({ name: companySizes.label }).from(companySizes),
    db.select({ name: sources.name }).from(sources),
  ]);
  const system = systemPrompt(
    marketRows.map((r) => r.name), sizeRows.map((r) => r.name), sourceRows.map((r) => r.name),
  );
  let reply: string;
  try {
    reply = await llm.generate({ system, prompt: `Dealbreakers:\n${text}`, json: true, temperature: 0 });
  } catch (err) {
    throw new HttpError(502, 'The dealbreaker reader is unavailable', { cause: err });
  }
  return nameExclusions(db, await resolveNames(db, parseNamesReply(reply)));
}
