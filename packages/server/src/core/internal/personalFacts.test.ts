import type { UserQuestions } from '@callback/shared';
import { describe, expect, it } from 'vitest';
import { answerFromFacts, factKind } from './personalFacts.js';

const facts: UserQuestions = {
  workAuthorized: true, needsSponsorship: false, desiredSalary: 185000, startDate: '2027-02-01',
  noticeDays: 14, willingToRelocate: false, canCommute: true, gender: 'female', race: 'declined',
  veteran: 'notVeteran', disability: 'no',
};

describe('factKind', () => {
  it.each([
    ['What are your salary expectations?', 'salary'],
    ['Desired compensation (USD)', 'salary'],
    ['Are you legally authorized to work in the United States?', 'workAuthorized'],
    ['Will you now or in the future require sponsorship for employment visa status?', 'sponsorship'],
    ['Are you authorized to work here without sponsorship?', 'sponsorship'],
    ['When can you start?', 'startDate'],
    ['What is your notice period?', 'notice'],
    ['Are you open to relocation?', 'relocation'],
    ['Can you commute to our NYC office?', 'commute'],
    ['Gender', 'gender'],
    ['Are you Hispanic/Latino?', 'race'],
    ['Veteran status', 'veteran'],
    ['Disability status', 'disability'],
  ])('%s → %s', (question, kind) => {
    expect(factKind(question)).toBe(kind);
  });

  it('leaves ordinary questions to the bank and the model', () => {
    for (const q of ['Why do you want to work here?', 'Describe a project you led', 'Link to your portfolio']) {
      expect(factKind(q)).toBeNull();
    }
  });
});

describe('answerFromFacts', () => {
  it('answers free-text questions from the saved fact', () => {
    expect(answerFromFacts('salary', facts)).toBe('185000');
    expect(answerFromFacts('startDate', facts)).toBe('2027-02-01');
    expect(answerFromFacts('notice', facts)).toBe('14 days');
    expect(answerFromFacts('workAuthorized', facts)).toBe('Yes');
    expect(answerFromFacts('relocation', facts)).toBe('No');
  });

  it('picks the matching option without confusing near neighbors', () => {
    expect(answerFromFacts('gender', facts, ['Male', 'Female', 'Decline to self-identify'])).toBe('Female');
    expect(answerFromFacts('race', facts, ['White', 'Asian', 'I don’t wish to answer'])).toBe('I don’t wish to answer');
    expect(answerFromFacts('veteran', facts, [
      'I identify as one or more of the classifications of protected veteran',
      'I am not a protected veteran',
      'I prefer not to answer',
    ])).toBe('I am not a protected veteran');
    expect(answerFromFacts('disability', facts, [
      'Yes, I have a disability (or previously had a disability)',
      'No, I do not have a disability and have not had one in the past',
      'I do not want to answer',
    ])).toMatch(/^No, I do not have/);
    expect(answerFromFacts('sponsorship', facts, ['Yes', 'No'])).toBe('No');
  });

  it('returns null when the fact is unset, there are no facts, or no option fits', () => {
    expect(answerFromFacts('salary', { ...facts, desiredSalary: null })).toBeNull();
    expect(answerFromFacts('gender', null)).toBeNull();
    expect(answerFromFacts('veteran', { ...facts, veteran: null }, ['Yes', 'No'])).toBeNull();
    expect(answerFromFacts('salary', facts, ['$100k–$150k', '$150k–$200k'])).toBeNull();
    expect(answerFromFacts('gender', facts, ['Man', 'Prefer not to say'])).toBeNull();
  });
});
