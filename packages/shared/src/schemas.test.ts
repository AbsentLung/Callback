import { describe, expect, it } from 'vitest';
import {
  meViewSchema, namedExclusionsSchema, putSearchProfileSchema, addUserSkillSchema, applicationsPageSchema,
  applicationsQuerySchema, applyResultSchema, approveApplicationSchema, handoffSchema, resolveApplicationSchema,
  answersPageSchema, answersQuerySchema, applicationDraftSchema, patchApplicationDraftSchema, cursorQuerySchema,
  exclusionsSchema, matchesPageSchema, progressEventSchema, patchMatchSchema, patchMeSchema, userQuestionsSchema,
} from './index.js';

describe('API schemas', () => {
  it('pages the answer bank with createdAt on each answer', () => {
    const answer = { id: 1, question: 'Desired salary', answer: '$175,000', approved: false, firstUsedAt: null, createdAt: '2026-12-03T10:00:00Z' };
    expect(answersPageSchema.parse({ items: [answer], nextCursor: 'abc' }).items[0]?.approved).toBe(false);
    expect(answersPageSchema.safeParse({ items: [{ ...answer, createdAt: undefined }], nextCursor: null }).success).toBe(false);
    expect(answersQuerySchema.parse({ q: ' salary ' })).toEqual({ q: 'salary', limit: 25 });
  });

  it('reads /me with its home location and resume details', () => {
    const me = {
      id: 1, email: 'joey@example.com', fullName: 'Joey', phone: null, homeLocationId: 13, postalCode: '11206',
      linkedinUrl: null, githubUrl: null, companyCapMax: 3, companyCapDays: 90, defaultMode: 'A',
      autopilot: 'answeredOnly', skipCoverLetter: false, plan: 'owner', hasResume: true,
      homeLocation: { id: 13, name: 'Williamsburg', kind: 'neighborhood', path: ['Brooklyn', 'New York City'] },
      resumeName: 'resume.pdf', resumeUploadedAt: '2026-11-03T15:00:00Z', onboardedAt: null,
    };
    expect(meViewSchema.parse(me).homeLocation?.name).toBe('Williamsburg');
    expect(meViewSchema.safeParse({ ...me, homeLocation: null, resumeName: null, resumeUploadedAt: null }).success).toBe(true);
    expect(meViewSchema.safeParse({ ...me, resumeUploadedAt: 'Dec 20' }).success).toBe(false);
  });

  it('rejects an empty PATCH body', () => {
    expect(patchMeSchema.safeParse({}).success).toBe(false);
    expect(patchMeSchema.safeParse({ defaultMode: 'B' }).success).toBe(true);
    expect(patchMeSchema.safeParse({ defaultMode: 'D' }).success).toBe(false);
  });

  it('adds a skill by id or by new name', () => {
    expect(addUserSkillSchema.safeParse({ skillId: 3, years: 4 }).success).toBe(true);
    expect(addUserSkillSchema.safeParse({ name: 'Rust', years: null }).success).toBe(true);
    expect(addUserSkillSchema.safeParse({ years: 2 }).success).toBe(false);
  });

  it('only lets the user vote +1/-1 and set saved or skipped', () => {
    expect(patchMatchSchema.safeParse({ vote: -1 }).success).toBe(true);
    expect(patchMatchSchema.safeParse({ vote: 2 }).success).toBe(false);
    expect(patchMatchSchema.safeParse({ state: 'applied' }).success).toBe(false);
    expect(patchMatchSchema.safeParse({}).success).toBe(false);
  });

  it('needs saveToBank on every approved answer', () => {
    const answer = { question: 'Why us?', answer: 'I use your app daily.' };
    expect(approveApplicationSchema.safeParse({ answers: [{ ...answer, saveToBank: true }] }).success)
      .toBe(true);
    expect(approveApplicationSchema.safeParse({ answers: [answer] }).success).toBe(false);
  });

  it('lists applications by tab, defaulting to applied', () => {
    expect(applicationsQuerySchema.parse({}).tab).toBe('applied');
    expect(applicationsQuerySchema.parse({ tab: 'needsYou' }).tab).toBe('needsYou');
    expect(applicationsQuerySchema.safeParse({ tab: 'skipped' }).success).toBe(false);
  });

  it('requires counts on list pages', () => {
    const page = { items: [], nextCursor: null };
    expect(applicationsPageSchema.safeParse({ ...page, counts: { needsYou: 2, applied: 47 } }).success).toBe(true);
    expect(applicationsPageSchema.safeParse(page).success).toBe(false);
    const counts = { new: 8, saved: 3, skipped: 0, applied: 1 };
    expect(matchesPageSchema.safeParse({ ...page, counts }).success).toBe(true);
    expect(matchesPageSchema.safeParse({ ...page, counts: { ...counts, new: -1 } }).success).toBe(false);
  });

  it('allows a draft with no answer (needs you) and no source', () => {
    const draft = { id: 1, question: 'On-call one week a month?', saveToBank: true, required: false };
    expect(applicationDraftSchema.safeParse({ ...draft, answer: null, source: null, confidence: null }).success).toBe(true);
    expect(applicationDraftSchema.safeParse({ ...draft, answer: 'Yes', source: 'answerBank', confidence: 'high' }).success).toBe(true);
    expect(applicationDraftSchema.safeParse({ ...draft, answer: 'Yes', source: 'guess', confidence: null }).success).toBe(false);
  });

  it('takes an optional trimmed search on the applications list', () => {
    expect(applicationsQuerySchema.parse({ tab: 'needsYou', q: '  ramp ' })).toMatchObject({ tab: 'needsYou', q: 'ramp' });
    expect(applicationsQuerySchema.parse({}).q).toBeUndefined();
    expect(applicationsQuerySchema.safeParse({ q: '   ' }).success).toBe(false);
  });

  it('saves a whole search profile with exclusion ids, and shows exclusions with names', () => {
    const fields = { name: 'Senior SWE', salaryFloor: 180_000, salaryCeiling: null, remoteOk: true, hybridOk: true, onsiteOk: true, fullTimeOk: true, partTimeOk: false, contractOk: false, internOk: false };
    const exclusions = { keywords: ['PHP'], companyIds: [3], skillIds: [], marketIds: [1, 2], companySizeIds: [4], sourceIds: [] };
    expect(putSearchProfileSchema.safeParse({ ...fields, jobTitles: ['Staff Backend Engineer'], locationIds: [7], exclusions }).success).toBe(true);
    expect(putSearchProfileSchema.safeParse({ ...fields, jobTitles: [], locationIds: [] }).success).toBe(false);
    const shown = { keywords: ['PHP'], companies: [{ id: 3, name: 'Meta' }], skills: [], markets: [{ id: 1, name: 'Crypto' }], companySizes: [{ id: 4, name: 'Enterprise (1,001+)' }], sources: [] };
    expect(namedExclusionsSchema.safeParse(shown).success).toBe(true);
    expect(namedExclusionsSchema.safeParse({ ...shown, companies: [3] }).success).toBe(false);
  });

  it('patches a draft with answer, saveToBank or both, but not neither', () => {
    expect(patchApplicationDraftSchema.safeParse({ answer: 'Yes' }).success).toBe(true);
    expect(patchApplicationDraftSchema.safeParse({ saveToBank: false }).success).toBe(true);
    expect(patchApplicationDraftSchema.safeParse({}).success).toBe(false);
  });

  it('only accepts the five apply steps in progress events', () => {
    const event = { message: 'Reading questions', at: '2026-12-27T10:00:00Z' };
    expect(progressEventSchema.safeParse({ ...event, step: 'waitingForYou' }).success).toBe(true);
    expect(progressEventSchema.safeParse({ ...event, step: 'filled' }).success).toBe(false);
  });

  it('requires a handoff reason when Apply hands off', () => {
    expect(applyResultSchema.safeParse({ outcome: 'handoff', handoff: 'login' }).success).toBe(true);
    expect(applyResultSchema.safeParse({ outcome: 'handoff' }).success).toBe(false);
  });

  it('takes an unclear result with a reason, stored as the unclear handoff', () => {
    expect(applyResultSchema.safeParse({ outcome: 'unclear', reason: "The page didn't change after Submit" }).success).toBe(true);
    expect(applyResultSchema.safeParse({ outcome: 'unclear' }).success).toBe(false);
    expect(applyResultSchema.safeParse({ outcome: 'unclear', reason: 'x'.repeat(2001) }).success).toBe(false);
    expect(handoffSchema.safeParse('unclear').success).toBe(true);
  });

  it('takes status and error on a list item', () => {
    const item = { id: 1, title: 'T', companyName: 'C', mode: 'A', handoff: null, appliedAt: null, location: null, salaryMin: null, salaryMax: null, unansweredDrafts: 0 };
    expect(applicationsPageSchema.shape.items.element.safeParse(item).success).toBe(false);
    expect(applicationsPageSchema.shape.items.element.parse({ ...item, status: 'stopped', error: 'Timed out' }).error).toBe('Timed out');
    expect(applicationsPageSchema.shape.items.element.safeParse({ ...item, error: null, status: 'failed' }).success).toBe(false);
  });

  it('settles an unclear attempt with a yes or no', () => {
    expect(resolveApplicationSchema.parse({ submitted: false })).toEqual({ submitted: false });
    expect(resolveApplicationSchema.safeParse({ submitted: 'yes' }).success).toBe(false);
    expect(resolveApplicationSchema.safeParse({}).success).toBe(false);
  });

  it('coerces and caps the page limit', () => {
    expect(cursorQuerySchema.parse({}).limit).toBe(25);
    expect(cursorQuerySchema.parse({ limit: '10' }).limit).toBe(10);
    expect(cursorQuerySchema.safeParse({ limit: '1000' }).success).toBe(false);
  });

  it('needs every exclusion list in one PUT', () => {
    const lists = { companyIds: [], skillIds: [], marketIds: [1], companySizeIds: [], sourceIds: [] };
    const full = { keywords: ['crypto'], ...lists };
    expect(exclusionsSchema.safeParse(full).success).toBe(true);
    expect(exclusionsSchema.safeParse({ keywords: [] }).success).toBe(false);
  });

  it('treats unanswered questions as null and dates as YYYY-MM-DD', () => {
    const blank = Object.fromEntries(Object.keys(userQuestionsSchema.shape).map((k) => [k, null]));
    expect(userQuestionsSchema.safeParse(blank).success).toBe(true);
    expect(userQuestionsSchema.safeParse({ ...blank, startDate: '2027-01-15' }).success).toBe(true);
    expect(userQuestionsSchema.safeParse({ ...blank, startDate: 'next week' }).success).toBe(false);
  });
});
