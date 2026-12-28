import {
  type Location, type MeView, type ResumeBasics, patchMeSchema, type PatchMe, userQuestionsSchema, type UserQuestions,
} from '@callback/shared';
import { useState } from 'react';
import { parseMoney } from './profileDraft';

type Optional = 'gender' | 'race' | 'veteran' | 'disability';
type YesNo = 'workAuthorized' | 'needsSponsorship' | 'willingToRelocate' | 'canCommute';

// What Save on the Profile screen covers: Basics and Questions, kept as the inputs show them.
export type AboutYouDraft = {
  fullName: string;
  email: string;
  phone: string;
  homeLocation: Location | null;
  postalCode: string;
  linkedinUrl: string;
  githubUrl: string;
  desiredSalary: string;
  startDate: string;
  noticeDays: string;
} & Pick<UserQuestions, YesNo | Optional>;

const text = (v: string | null) => v ?? '';
const orNull = (v: string) => (v.trim() === '' ? null : v.trim());

export function toAboutYouDraft(me: MeView, q: UserQuestions): AboutYouDraft {
  return {
    fullName: me.fullName, email: me.email, phone: text(me.phone), homeLocation: me.homeLocation,
    postalCode: text(me.postalCode), linkedinUrl: text(me.linkedinUrl), githubUrl: text(me.githubUrl),
    desiredSalary: q.desiredSalary === null ? '' : String(q.desiredSalary),
    startDate: text(q.startDate), noticeDays: q.noticeDays === null ? '' : String(q.noticeDays),
    workAuthorized: q.workAuthorized, needsSponsorship: q.needsSponsorship,
    willingToRelocate: q.willingToRelocate, canCommute: q.canCommute,
    gender: q.gender, race: q.race, veteran: q.veteran, disability: q.disability,
  };
}

const problems: [keyof AboutYouDraft, string][] = [
  ['fullName', 'Add your full name.'],
  ['email', 'Check the email address.'],
  ['linkedinUrl', 'LinkedIn must be a full URL (https://…).'],
  ['githubUrl', 'GitHub must be a full URL (https://…).'],
  ['startDate', 'Start date must look like 2027-02-01.'],
  ['noticeDays', 'Notice period must be 0 to 365 days.'],
];

// The bodies Save sends, or the first thing to fix before it can.
export function toSaveBodies(d: AboutYouDraft): { basics: PatchMe; questions: UserQuestions } | { problem: string } {
  const basics = patchMeSchema.safeParse({
    fullName: d.fullName, email: d.email.trim(), phone: orNull(d.phone), homeLocationId: d.homeLocation?.id ?? null,
    postalCode: orNull(d.postalCode), linkedinUrl: orNull(d.linkedinUrl), githubUrl: orNull(d.githubUrl),
  });
  const questions = userQuestionsSchema.safeParse({
    workAuthorized: d.workAuthorized, needsSponsorship: d.needsSponsorship,
    willingToRelocate: d.willingToRelocate, canCommute: d.canCommute,
    desiredSalary: parseMoney(d.desiredSalary), startDate: orNull(d.startDate),
    noticeDays: d.noticeDays.trim() === '' ? null : Number(d.noticeDays),
    gender: d.gender, race: d.race, veteran: d.veteran, disability: d.disability,
  });
  if (basics.success && questions.success) return { basics: basics.data, questions: questions.data };
  const failed = new Set([...(basics.error?.issues ?? []), ...(questions.error?.issues ?? [])].map((i) => String(i.path[0])));
  return { problem: problems.find(([field]) => failed.has(field))?.[1] ?? 'Check your answers.' };
}

// The resume only fills fields still blank, so nothing the user typed is overwritten.
export function fillBlankBasics(d: AboutYouDraft, basics: ResumeBasics, home: Location | null = null): AboutYouDraft {
  const fill = (current: string, proposed: string | null) => (current.trim() === '' && proposed ? proposed : current);
  return {
    ...d,
    fullName: fill(d.fullName, basics.fullName), email: fill(d.email, basics.email), phone: fill(d.phone, basics.phone),
    linkedinUrl: fill(d.linkedinUrl, basics.linkedinUrl), githubUrl: fill(d.githubUrl, basics.githubUrl),
    homeLocation: d.homeLocation ?? home,
  };
}

export function useAboutYouDraft(me: MeView, questions: UserQuestions) {
  const [draft, setDraft] = useState(() => toAboutYouDraft(me, questions));
  const set = <K extends keyof AboutYouDraft>(key: K, value: AboutYouDraft[K]) =>
    setDraft((d) => ({ ...d, [key]: value }));
  return { draft, set, fillFromResume: (basics: ResumeBasics, home: Location | null = null) => setDraft((d) => fillBlankBasics(d, basics, home)) };
}
