import { decodeEntities, htmlToText } from '../normalize/text.js';
import type { Employment, PostedPay, WorkSetup } from './types.js';

export type HnRole = { title: string; locationNames: string[]; workSetup: WorkSetup; employment: Employment; pay: PostedPay | null };
export type HnJobs = { companyName: string; roles: HnRole[] };

const roleWord = /\b(engineers?|engineering|developers?|designers?|managers?|scientists?|leads?|head of|directors?|analysts?|architects?|sre|devops|researchers?|specialists?|recruiters?|marketing|sales|consultants?|administrators?|technicians?|writers?|officers?|counsel|accountants?|fde|ml eng|full[- ]?stack|front[- ]?end|back[- ]?end|interns?|cto|vp|product|support|success|operations|technical staff)\b/i;
const setupWord = /\b(remote|hybrid|on-?site|in[- ]office)\b/i;
const employmentWord = /\b(full[- ]?time|part[- ]?time|contract(?:or)?|intern(?:ship)?|freelance)\b/i;
const urlLike = /https?:\/\/|\bwww\.|^[\w-]+(\.[\w-]+)+\/?$/i;
const amount = /([$€£])?\s?(\d{1,3}(?:[.,]\d{3})*(?:\.\d+)?)\s?(k)?\b/gi;
const skipWord = /\b(visa|sponsor|equity|relocation|junior|senior|principal)\b.*$/i;
// Words that say "where" without naming a place we can resolve.
const notAPlace = /time ?zones?|worldwide|anywhere|global|±|\+\/-|\b(cet|est|pst|utc|gmt|amer|emea|apac|latam)\b|\d/i;

function employmentOf(text: string): Employment | null {
  const m = employmentWord.exec(text)?.[1]?.toLowerCase();
  if (!m) return null;
  if (m.startsWith('full')) return 'fullTime';
  if (m.startsWith('part')) return 'partTime';
  if (m.startsWith('intern')) return 'intern';
  return 'contract';
}

// "$80k to $160k", "220K–300K", "$25 USD/hour": the lowest and highest amounts in the part.
export function payOf(text: string): PostedPay | null {
  if (!/[$€£]|\d\s?k\b|\b(usd|eur|gbp)\b/i.test(text)) return null;
  const values: number[] = [];
  let symbol: string | undefined;
  for (const m of text.matchAll(amount)) {
    const n = Number(m[2]!.replace(/,/g, '')) * (m[3] ? 1000 : 1);
    if (n > 0) values.push(n);
    symbol ??= m[1];
  }
  if (values.length === 0) return null;
  const code = /\b(usd|eur|gbp)\b/i.exec(text)?.[1]?.toUpperCase();
  const currency = code ?? (symbol === '€' ? 'EUR' : symbol === '£' ? 'GBP' : symbol === '$' ? 'USD' : null);
  const hourly = /\/\s?h(ou)?r|per hour|hourly/i.test(text);
  return { min: Math.min(...values), max: Math.max(...values), currency, interval: hourly ? 'hour' : 'year' };
}

// "Senior Software Engineer, Software Engineer" is two roles; "Infrastructure / Platform Engineer" is one.
function rolesOf(part: string): string[] {
  const pieces = part.split(/\s*[,;/]\s*|\s+(?:&|and)\s+/).map((p) => p.trim()).filter(Boolean);
  return pieces.length > 1 && pieces.every((p) => roleWord.test(p)) ? pieces : [part];
}

// "Athens, Greece / REMOTE", "REMOTE (US/Canada)", "HYBRID (Berlin) or US remote". Only places inside
// "Remote (...)" or next to the word remote are remote; a bare "REMOTE" names no place.
function placesOf(part: string): string[] {
  const out: string[] = [];
  const add = (raw: string, remote: boolean) => {
    for (const token of raw.split(/\s*\/\s*|\s*;\s*|\s+or\s+|\s+&\s+|\s+and\s+/i)) {
      const name = token.replace(new RegExp(setupWord.source, 'gi'), ' ').replace(/\s+/g, ' ')
        .replace(/^[\s,:-]+|[\s,:-]+$/g, '').replace(/^(in|near)\s+/i, '').replace(/\s+(based|only)$/i, '');
      if (name.length < 2 || name.length > 60 || notAPlace.test(name) || /^(or|and|the|see below)$/i.test(name)) continue;
      out.push(remote || /\bremote\b/i.test(token) ? `Remote, ${name}` : name);
    }
  };
  const rest = part.replace(/\bremote\s*\(([^)]*)\)/gi, (_, inner: string) => {
    add(inner, true);
    return ' / ';
  });
  add(rest.replace(/[()]/g, ' / '), false);
  return out;
}

function setupOf(parts: string[]): WorkSetup {
  const all = parts.join(' ').toLowerCase();
  if (/\bhybrid\b/.test(all)) return 'hybrid';
  const remote = /\bremote\b/.test(all);
  const onsite = /\bon-?site\b|\bin[- ]office\b/.test(all);
  if (remote && onsite) return 'unknown';
  return remote ? 'remote' : onsite ? 'onsite' : 'unknown';
}

const firstLine = (html: string) => htmlToText(html.split(/<p>/i)[0] ?? '').split(/\n/)[0]!.trim();

// The usual first line: "Company | Role(s) | Place | Remote | Full-time | $pay | link".
// Returns null when it doesn't look like that; the LLM reads those comments instead (Q17).
export function parseHnComment(html: string): HnJobs | null {
  const parts = firstLine(html).split(/\s*\|\s*|\s+[–—]\s+|\s+--\s+/).map((p) => p.trim()).filter(Boolean);
  if (parts.length < 3) return null;
  const companyName = parts[0]!.replace(/\s*\((?:YC|Y Combinator)[^)]*\)/i, '').replace(/\s+YC\s*['’]?\s*\w*$/i, '').trim();
  if (!companyName || roleWord.test(companyName) || /https?:\/\/|\bwww\./i.test(companyName)) return null;
  const titles: string[] = [];
  const placeParts: string[] = [];
  const setupParts: string[] = [];
  let employment: Employment = 'unknown';
  let pay: PostedPay | null = null;
  for (const part of parts.slice(1)) {
    if (urlLike.test(part)) continue;
    const emp = employmentOf(part);
    if (emp) {
      employment = emp;
      continue;
    }
    if (setupWord.test(part)) {
      setupParts.push(part);
      placeParts.push(part);
      continue;
    }
    const p = payOf(part);
    if (p) {
      pay ??= p;
      continue;
    }
    if (roleWord.test(part)) titles.push(...rolesOf(part));
    else if (!skipWord.test(part)) placeParts.push(part);
  }
  if (titles.length === 0) return null;
  const locationNames = placeParts.flatMap(placesOf);
  const workSetup = setupOf(setupParts);
  return { companyName, roles: titles.map((title) => ({ title, locationNames, workSetup, employment, pay })) };
}

const notApply = /news\.ycombinator\.com|linkedin\.com|twitter\.com|\bx\.com|github\.com|youtube\.com|medium\.com|^mailto:/i;
const applyHint = /careers?|jobs?|apply|greenhouse|lever\.co|ashbyhq|workable|recruitee|breezy|wellfound/i;

// Prefer the company's own application link over the HN comment (Joey, 2026-12-28).
export function applyUrlOf(html: string): string | null {
  const links = [...html.matchAll(/href="([^"]+)"/g)].map((m) => decodeEntities(m[1]!)).filter((u) => /^https?:\/\//.test(u) && !notApply.test(u));
  return links.find((u) => applyHint.test(u)) ?? links[0] ?? null;
}
