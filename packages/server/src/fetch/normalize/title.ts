import type { jobLevels } from '@callback/shared';
import type { Employment } from '../sources/types.js';

export type JobLevel = (typeof jobLevels)[number];

const abbreviations: [RegExp, string][] = [
  [/\bsr\b\.?/g, 'senior'],
  [/\bjr\b\.?/g, 'junior'],
  [/\bswe\b/g, 'software engineer'],
  [/\beng\b\.?/g, 'engineer'],
  [/\bmgr\b\.?/g, 'manager'],
];

// Dedupe key: same role at the same company reads the same across sources.
export function titleKey(title: string): string {
  let t = title.toLowerCase().replace(/\([^)]*\)/g, ' ');
  for (const [re, full] of abbreviations) t = t.replace(re, full);
  return t.replace(/[^\p{L}\p{N}+#]+/gu, ' ').trim().replace(/\s+/g, ' ');
}

// First match wins, so more specific levels come first; "lead" counts as senior.
const levelRules: [RegExp, JobLevel][] = [
  [/\bintern(ship)?\b|\bco-?op\b/, 'intern'],
  [/\b(chief|cto|ceo|cfo|vp|vice president|head of)\b/, 'executive'],
  [/\bdirector\b/, 'director'],
  [/\b(engineering|software|development) manager\b|\bmanager,? (of )?(software )?engineering\b/, 'manager'],
  [/\b(principal|distinguished|fellow)\b/, 'principal'],
  [/\bstaff\b/, 'staff'],
  [/\b(senior|lead|iii|iv)\b/, 'senior'],
  [/\b(junior|entry level|new grad|graduate)\b|\bi\b$/, 'junior'],
  [/\b(mid level|ii)\b/, 'mid'],
];

export function detectLevel(title: string): JobLevel {
  const t = titleKey(title);
  return levelRules.find(([re]) => re.test(t))?.[1] ?? 'unknown';
}

// Uses the raw title: "(Contract)" in parentheses still counts here.
export function employmentFromTitle(title: string): Employment {
  const t = title.toLowerCase();
  if (/\bintern(ship)?\b/.test(t)) return 'intern';
  if (/\b(contract|contractor|freelance)\b/.test(t)) return 'contract';
  if (/\bpart[- ]time\b/.test(t)) return 'partTime';
  return 'unknown';
}
