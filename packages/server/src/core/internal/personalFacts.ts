import type { UserQuestions } from '@callback/shared';

export type FactKind =
  | 'gender' | 'race' | 'veteran' | 'disability' | 'sponsorship' | 'workAuthorized'
  | 'salary' | 'startDate' | 'notice' | 'relocation' | 'commute';

// Checked in order: EEO first, and sponsorship before authorization ("authorized ... sponsorship").
const kinds: [FactKind, RegExp][] = [
  ['gender', /\b(gender|sex|pronouns?)\b/],
  ['race', /\b(race|racial|ethnicity|ethnic|hispanic|latino|latinx)\b/],
  ['veteran', /\b(veteran|military|armed forces)\b/],
  ['disability', /\bdisabilit(y|ies)\b|\bdisabled\b/],
  ['sponsorship', /\bsponsor(ship)?\b|\bvisa\b/],
  ['workAuthorized', /\b(authori[sz]ed|authori[sz]ation|eligible|right to work|work permit|legally (able|permitted))\b/],
  ['salary', /\b(salary|compensation|hourly rate)\b|\bpay\b.*\b(expect\w*|desired|range)\b|\bdesired pay\b/],
  ['startDate', /\bstart date\b|\b(when|earliest).*\bstart\b|\bavailable to start\b/],
  ['notice', /\bnotice\b/],
  ['relocation', /\breloca\w*\b/],
  ['commute', /\bcommut\w*\b/],
];

// Punctuation becomes a space here, so "Race/Ethnicity" is still two words.
const words = (text: string) =>
  text.toLowerCase().replace(/[’']/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

// A personal fact the model can't know; null means an ordinary question.
export function factKind(question: string): FactKind | null {
  const text = words(question);
  return kinds.find(([, re]) => re.test(text))?.[0] ?? null;
}

type Rule = [value: string, re: RegExp];
const declined: Rule = ['declined', /\b(decline|prefer not|not wish|do not wish|dont wish|rather not)\b/];

// For each option, the first rule that matches says which value it stands for.
const optionRules: Record<'gender' | 'race' | 'veteran' | 'disability' | 'yesNo', Rule[]> = {
  gender: [declined, ['nonBinary', /\bnon ?binary\b/], ['female', /\b(female|woman)\b/], ['male', /\b(male|man)\b/]],
  race: [
    declined, ['twoOrMore', /\btwo or more\b/], ['hispanicOrLatino', /\b(hispanic|latino|latinx)\b/],
    ['blackOrAfricanAmerican', /\b(black|african american)\b/], ['asian', /\basian\b/],
    ['nativeHawaiianOrPacificIslander', /\b(hawaiian|pacific islander)\b/],
    ['americanIndianOrAlaskaNative', /\b(american indian|alaska native)\b/], ['white', /\bwhite\b/],
  ],
  veteran: [declined, ['notVeteran', /\bnot\b/], ['protectedVeteran', /\b(veteran|identify)\b/]],
  disability: [declined, ['no', /\b(no|do not have|dont have)\b/], ['yes', /\b(yes|have a disability)\b/]],
  yesNo: [['no', /^no\b/], ['yes', /^yes\b/]],
};

const labels: Record<string, string> = {
  male: 'Male', female: 'Female', nonBinary: 'Non-binary', declined: 'I prefer not to say',
  hispanicOrLatino: 'Hispanic or Latino', white: 'White', blackOrAfricanAmerican: 'Black or African American',
  asian: 'Asian', nativeHawaiianOrPacificIslander: 'Native Hawaiian or Other Pacific Islander',
  americanIndianOrAlaskaNative: 'American Indian or Alaska Native', twoOrMore: 'Two or more races',
  protectedVeteran: 'I am a protected veteran', notVeteran: 'I am not a protected veteran',
  yes: 'Yes', no: 'No',
};

function pick(value: string, rules: Rule[], options: string[] | undefined): string | null {
  if (!options?.length) return labels[value] ?? null;
  const meaning = (o: string) => rules.find(([, re]) => re.test(words(o)))?.[0];
  return options.find((o) => meaning(o) === value) ?? null;
}

const yesNo = (v: boolean | null, options?: string[]) => (v === null ? null : pick(v ? 'yes' : 'no', optionRules.yesNo, options));
const free = (v: string | null, options?: string[]) => (v === null || options?.length ? null : v);

// The saved fact as an answer, or null when it isn't set (or doesn't fit the options).
export function answerFromFacts(kind: FactKind, facts: UserQuestions | null, options?: string[]): string | null {
  if (!facts) return null;
  switch (kind) {
    case 'gender': return facts.gender && pick(facts.gender, optionRules.gender, options);
    case 'race': return facts.race && pick(facts.race, optionRules.race, options);
    case 'veteran': return facts.veteran && pick(facts.veteran, optionRules.veteran, options);
    case 'disability': return facts.disability && pick(facts.disability, optionRules.disability, options);
    case 'sponsorship': return yesNo(facts.needsSponsorship, options);
    case 'workAuthorized': return yesNo(facts.workAuthorized, options);
    case 'relocation': return yesNo(facts.willingToRelocate, options);
    case 'commute': return yesNo(facts.canCommute, options);
    case 'salary': return free(facts.desiredSalary === null ? null : String(facts.desiredSalary), options);
    case 'startDate': return free(facts.startDate, options);
    case 'notice': return free(facts.noticeDays === null ? null : `${facts.noticeDays} days`, options);
  }
}
