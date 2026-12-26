import { describe, expect, it } from 'vitest';
import {
  addUserSkillSchema, applyResultSchema, approveApplicationSchema, cursorQuerySchema, exclusionsSchema, patchMatchSchema,
  patchMeSchema, userQuestionsSchema,
} from './index.js';

describe('API schemas', () => {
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

  it('requires a handoff reason when Apply hands off', () => {
    expect(applyResultSchema.safeParse({ outcome: 'handoff', handoff: 'login' }).success).toBe(true);
    expect(applyResultSchema.safeParse({ outcome: 'handoff' }).success).toBe(false);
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
