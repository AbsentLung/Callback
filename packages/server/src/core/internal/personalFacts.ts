import type { UserQuestions } from '@callback/shared';

export type FactKind =
  | 'gender' | 'race' | 'veteran' | 'disability' | 'sponsorship' | 'workAuthorized' | 'authorizedNoSponsor'
  | 'salary' | 'startDate' | 'notice' | 'relocation' | 'commute'
  // Personal, but no saved fact answers them: only an exact saved answer, else Needs you.
  | 'currentSalary' | 'pronouns' | 'authorizedElsewhere' | 'citizenship';

// Whole question shapes, not single words, so "race condition" or "Visa payment APIs" aren't facts.
// Checked in order: the more specific shape first.
const shapes: [FactKind, RegExp][] = [
  ['pronouns', /\bpronouns?\b/],
  ['gender', /^(what is your )?(gender|sex)( identity)?$|\bwhat is your gender\b|\byour gender( identity)?\b|\bgender identity\b|\bidentify your gender\b/],
  ['race', /^(race|ethnicity|race (and |or )?ethnicity)$|\byour (race|ethnicity|racial|ethnic)\b|\bare you hispanic (or )?latin[oax]\b|\bhispanic or latin[oax]\b|\b(racial|ethnic) (background|identity|group|origin)\b/],
  ['veteran', /\bveteran status\b|\bprotected veteran\b|\bare you a (us |u s )?veteran\b|\bserved in the (us |u s )?(military|armed forces)\b/],
  ['disability', /\bdisability status\b|\b(do|did) you have (or have had )?a disability\b|\bhave (had )?a disability\b/],
  ['citizenship', /\bare you an? (\w+ ){0,3}citizen\b|\b(your|country of) citizenship\b|^citizenship( status)?$|\bcitizenship status\b/],
  ['authorizedNoSponsor', /\b(authori[sz]ed|eligible|permitted|able) to work\b.*\bwithout\b.*\bsponsor/],
  ['sponsorship', /\b(require|need)\b.*\bsponsor|\bsponsorship\b.*\b(require|need)|\b(require|need) a (work )?visa\b/],
  ['workAuthorized', /\b(authori[sz]ed|eligible|permitted) to work\b|\bright to work\b|\bwork authori[sz]ation\b|\blegally (able|allowed) to work\b/],
  ['currentSalary', /\b(current|present|most recent|last|previous) (base )?(salary|compensation|pay)\b/],
  ['salary', /\b(desired|expected|target|minimum) (base )?(salary|compensation|pay)\b|\b(salary|compensation|pay) (expectations?|requirements?|range)\b|\bwhat (salary|compensation)\b.*\b(looking for|expect\w*|want)\b/],
  ['startDate', /\bstart date\b|\b(when|how soon) (can|could|would) you (start|begin)\b|\bearliest\b.*\b(start|begin)\b|\bavailable to start\b/],
  ['notice', /\bnotice period\b|\bhow (much|many (weeks|days)) (of )?notice\b|\bnotice\b.*\b(current|present) employer\b/],
  ['relocation', /\b(willing|open|able) to relocat\w*\b|\bconsider relocating\b|\bopen to relocation\b/],
  ['commute', /\b(able|willing) to commute\b|\bcan you commute\b|\bcommut\w* to\b/],
];

const usPlace = /^(the )?(united states( of america)?|us|usa|u s( a)?|america)\b/;
// "in the future", "in this role" aren't places.
const notPlace = /^(the )?(future|role|position|order|office)\b|^this (role|position|company)\b/;

// Saved authorization facts are about the US only; a question naming anywhere else isn't covered.
function namesOtherPlace(text: string): boolean {
  return [...text.matchAll(/\b(?:in|within) (.+?)(?= for | without | now |$)/g)]
    .some(([, place]) => !usPlace.test(place!) && !notPlace.test(place!));
}

// Filler around a commute place: "our Austin office 3 days a week" names just "austin".
const commuteFiller = /\b(to|into|in|at|near|our|the|your|an?|this|that|office|offices|location|site|campus|hq|headquarters|workplace|work|daily|each|every|on|for|days?|weeks?|times?|per|hybrid|basis|regularly|onsite|\d+)\b/g;

// The place a commute question names, or null for "Can you commute to the office?".
export function commutePlace(question: string): string | null {
  const rest = /\bcommut\w*\b(.*)$/.exec(words(question))?.[1] ?? '';
  return rest.replace(commuteFiller, ' ').replace(/\s+/g, ' ').trim() || null;
}

// Punctuation becomes a space here, so "Race/Ethnicity" is still two words.
const words = (text: string) =>
  text.toLowerCase().replace(/[’']/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

const workKinds: FactKind[] = ['workAuthorized', 'sponsorship', 'authorizedNoSponsor'];

// A personal fact the model must never draft; null means an ordinary question.
export function factKind(question: string): FactKind | null {
  const text = words(question);
  const kind = shapes.find(([, re]) => re.test(text))?.[0] ?? null;
  return kind && workKinds.includes(kind) && namesOtherPlace(text) ? 'authorizedElsewhere' : kind;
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

// Yes needs both facts; either one alone can rule it out.
function withoutSponsorship(f: UserQuestions): boolean | null {
  if (f.workAuthorized === false || f.needsSponsorship === true) return false;
  if (f.workAuthorized === true && f.needsSponsorship === false) return true;
  return null;
}

// The saved fact as an answer, or null when it isn't set (or doesn't fit the options).
export function answerFromFacts(kind: FactKind, facts: UserQuestions | null, options?: string[]): string | null {
  if (!facts) return null;
  switch (kind) {
    case 'gender': return facts.gender && pick(facts.gender, optionRules.gender, options);
    case 'race': return facts.race && pick(facts.race, optionRules.race, options);
    case 'veteran': return facts.veteran && pick(facts.veteran, optionRules.veteran, options);
    case 'disability': return facts.disability && pick(facts.disability, optionRules.disability, options);
    case 'sponsorship': return yesNo(facts.needsSponsorship, options);
    case 'authorizedNoSponsor': return yesNo(withoutSponsorship(facts), options);
    case 'workAuthorized': return yesNo(facts.workAuthorized, options);
    case 'relocation': return yesNo(facts.willingToRelocate, options);
    case 'commute': return yesNo(facts.canCommute, options);
    case 'salary': return free(facts.desiredSalary === null ? null : String(facts.desiredSalary), options);
    case 'startDate': return free(facts.startDate, options);
    case 'notice': return free(facts.noticeDays === null ? null : `${facts.noticeDays} days`, options);
    case 'currentSalary': case 'pronouns': case 'authorizedElsewhere': case 'citizenship': return null;
  }
}
